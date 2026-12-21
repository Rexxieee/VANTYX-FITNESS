import logging
from datetime import date
from pathlib import PurePosixPath
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.concurrency import run_in_threadpool

from app.db import supabase
from app.dependencies import get_current_user
from app.models.schemas import (
    DailyDietSummaryResponse,
    MealAnalysisResponse,
    MealLogCreateRequest,
    MealLogResponse,
    MealPhotoCleanupRequest,
    MealPlanRequest,
    MealPlanResponse,
)
from app.services.gemini_ai import (
    MealAnalysisError,
    MealPlanError,
    analyze_meal,
    generate_meal_plan,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/diet", tags=["diet"])

MEAL_PHOTOS_BUCKET = "meal-photos"
SIGNED_URL_TTL_SECONDS = 3600
MAX_PHOTO_SIZE_BYTES = 8 * 1024 * 1024  # 8 MB
UPLOAD_READ_CHUNK_BYTES = 64 * 1024  # 64 KB


def _validate_user_photo_path(raw_path: str, user_id: str) -> str:
    """Strictly validate that a storage path is a direct child of '{user_id}/' with no traversal."""
    cleaned = raw_path.strip()
    if not cleaned or "\\" in cleaned or "\x00" in cleaned or cleaned.startswith("/"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid meal photo path.",
        )
    parts = PurePosixPath(cleaned).parts
    if (
        len(parts) != 2
        or parts[0] != user_id
        or parts[1] in ("", ".", "..")
        or cleaned != f"{parts[0]}/{parts[1]}"
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid meal photo path.",
        )
    return cleaned


async def _read_upload_limited(upload: UploadFile, max_bytes: int) -> bytes:
    """Stream an uploaded file in chunks and reject payloads exceeding max_bytes before OOM."""
    chunks: list[bytes] = []
    total = 0
    while True:
        chunk = await upload.read(UPLOAD_READ_CHUNK_BYTES)
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail="Image exceeds the 8 MB maximum size limit.",
            )
        chunks.append(chunk)
    return b"".join(chunks)


def _remove_meal_photo_best_effort(photo_path: str) -> None:
    try:
        supabase.storage.from_(MEAL_PHOTOS_BUCKET).remove([photo_path])
    except Exception:
        logger.warning("Best-effort photo removal failed for %s", photo_path)

ALLOWED_IMAGE_MIME_TO_EXT: dict[str, str] = {
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/heic": "heic",
    "image/heif": "heif",
}


def compute_daily_macro_summary(
    meals: list[dict[str, Any]],
    profile_targets: dict[str, Any] | None = None,
) -> dict[str, dict[str, int | float]]:
    """Deterministically sum logged meal macros and compute targets, remaining, and raw deltas."""
    total_kcal = int(sum(int(m.get("kcal") or 0) for m in meals))
    total_protein = round(sum(float(m.get("protein_g") or 0.0) for m in meals), 1)
    total_carbs = round(sum(float(m.get("carbs_g") or 0.0) for m in meals), 1)
    total_fat = round(sum(float(m.get("fat_g") or 0.0) for m in meals), 1)

    t = profile_targets or {}
    target_kcal = int(t.get("target_kcal") or 0)
    target_protein = round(float(t.get("target_protein_g") or 0.0), 1)
    target_carbs = round(float(t.get("target_carbs_g") or 0.0), 1)
    target_fat = round(float(t.get("target_fat_g") or 0.0), 1)

    delta_kcal = target_kcal - total_kcal
    delta_protein = round(target_protein - total_protein, 1)
    delta_carbs = round(target_carbs - total_carbs, 1)
    delta_fat = round(target_fat - total_fat, 1)

    return {
        "totals": {
            "kcal": total_kcal,
            "protein_g": total_protein,
            "carbs_g": total_carbs,
            "fat_g": total_fat,
        },
        "targets": {
            "kcal": target_kcal,
            "protein_g": target_protein,
            "carbs_g": target_carbs,
            "fat_g": target_fat,
        },
        "remaining": {
            "kcal": max(0, delta_kcal),
            "protein_g": round(max(0.0, delta_protein), 1),
            "carbs_g": round(max(0.0, delta_carbs), 1),
            "fat_g": round(max(0.0, delta_fat), 1),
        },
        "delta": {
            "kcal": delta_kcal,
            "protein_g": delta_protein,
            "carbs_g": delta_carbs,
            "fat_g": delta_fat,
        },
    }


def _create_signed_photo_url(photo_path: str | None) -> str | None:
    """Generate a short-lived signed URL for a private meal-photos object."""
    if not photo_path:
        return None
    try:
        res = supabase.storage.from_(MEAL_PHOTOS_BUCKET).create_signed_url(
            photo_path,
            SIGNED_URL_TTL_SECONDS,
        )
        if isinstance(res, dict):
            return (
                res.get("signedURL")
                or res.get("signedUrl")
                or res.get("signed_url")
            )
    except Exception:
        logger.warning("Failed to sign meal photo URL for path %s", photo_path)
    return None


@router.get("/summary", response_model=DailyDietSummaryResponse)
def get_diet_summary(
    target_date: date | None = Query(default=None),
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Return daily logged meals (with signed photo URLs) and deterministic macro rollups."""
    resolved_date = target_date or date.today()

    meals_res = (
        supabase.table("meal_logs")
        .select("*")
        .eq("user_id", user_id)
        .eq("logged_date", resolved_date.isoformat())
        .order("created_at", desc=True)
        .execute()
    )
    raw_meals = meals_res.data or []

    enriched_meals: list[dict[str, Any]] = []
    for meal in raw_meals:
        photo_url = _create_signed_photo_url(meal.get("photo_path"))
        enriched_meals.append({**meal, "photo_url": photo_url})

    profile_res = (
        supabase.table("profiles")
        .select("target_kcal, target_protein_g, target_carbs_g, target_fat_g")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    profile_targets = profile_res.data[0] if profile_res.data else None

    rollup = compute_daily_macro_summary(enriched_meals, profile_targets)
    return {
        "date": resolved_date,
        **rollup,
        "meals": enriched_meals,
    }


@router.post("/analyze", response_model=MealAnalysisResponse)
async def analyze_meal_endpoint(
    description: str | None = Form(default=None),
    photo: UploadFile | None = File(default=None),
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Upload optional meal photo to private storage and estimate macros via Gemini Pro (Flash fallback)."""
    cleaned_desc = description.strip() if description else ""
    has_photo = photo is not None and bool(photo.filename)

    if not cleaned_desc and not has_photo:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide a meal photo, a text description, or both.",
        )

    image_bytes: bytes | None = None
    mime_type: str | None = None
    photo_path: str | None = None
    photo_preview_url: str | None = None

    if has_photo and photo is not None:
        raw_mime = (photo.content_type or "").lower().strip()
        if raw_mime not in ALLOWED_IMAGE_MIME_TO_EXT:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unsupported image format. Upload JPEG, PNG, WebP, or HEIC.",
            )
        mime_type = "image/jpeg" if raw_mime == "image/jpg" else raw_mime
        ext = ALLOWED_IMAGE_MIME_TO_EXT[raw_mime]

        image_bytes = await _read_upload_limited(photo, MAX_PHOTO_SIZE_BYTES)
        if not image_bytes:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded image file is empty.",
            )

        photo_path = f"{user_id}/{uuid4()}.{ext}"
        try:
            def _upload_and_sign() -> str | None:
                supabase.storage.from_(MEAL_PHOTOS_BUCKET).upload(
                    path=photo_path,
                    file=image_bytes,
                    file_options={"content-type": mime_type},
                )
                return _create_signed_photo_url(photo_path)

            photo_preview_url = await run_in_threadpool(_upload_and_sign)
        except Exception as exc:
            logger.exception("Failed to upload meal photo to Supabase Storage.")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to store meal photo. Please try again.",
            ) from exc

    try:
        analysis = await run_in_threadpool(
            analyze_meal,
            description=cleaned_desc or None,
            image_bytes=image_bytes,
            image_mime_type=mime_type,
        )
    except MealAnalysisError as exc:
        if photo_path:
            await run_in_threadpool(_remove_meal_photo_best_effort, photo_path)
        raise HTTPException(
            status_code=exc.status_code,
            detail=exc.message,
        ) from exc
    except Exception:
        if photo_path:
            await run_in_threadpool(_remove_meal_photo_best_effort, photo_path)
        raise

    return {
        **analysis,
        "photo_path": photo_path,
        "photo_preview_url": photo_preview_url,
        "source": "vision" if has_photo else "text",
    }


@router.post("/photos/cleanup")
def cleanup_unconfirmed_meal_photo(
    payload: MealPhotoCleanupRequest,
    user_id: str = Depends(get_current_user),
) -> dict[str, bool]:
    """Delete an unconfirmed meal photo if it belongs to the user and is not linked to any log."""
    validated_path = _validate_user_photo_path(payload.photo_path, user_id)
    in_use = (
        supabase.table("meal_logs")
        .select("id")
        .eq("user_id", user_id)
        .eq("photo_path", validated_path)
        .limit(1)
        .execute()
    )
    if in_use.data:
        return {"deleted": False}
    _remove_meal_photo_best_effort(validated_path)
    return {"deleted": True}


@router.post("/meals", response_model=MealLogResponse, status_code=status.HTTP_201_CREATED)
def create_meal_log(
    payload: MealLogCreateRequest,
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Save a confirmed meal entry into meal_logs."""
    photo_path = (
        _validate_user_photo_path(payload.photo_path, user_id)
        if payload.photo_path and payload.photo_path.strip()
        else None
    )

    record = {
        "user_id": user_id,
        "logged_date": (payload.logged_date or date.today()).isoformat(),
        "meal_name": payload.meal_name.strip(),
        "kcal": payload.kcal,
        "protein_g": round(payload.protein_g, 2),
        "carbs_g": round(payload.carbs_g, 2),
        "fat_g": round(payload.fat_g, 2),
        "photo_path": photo_path,
        "source": payload.source,
        "ai_notes": payload.ai_notes.strip() if payload.ai_notes and payload.ai_notes.strip() else None,
    }

    inserted = supabase.table("meal_logs").insert(record).execute()
    if not inserted.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save meal log",
        )

    saved = inserted.data[0]
    return {
        **saved,
        "photo_url": _create_signed_photo_url(saved.get("photo_path")),
    }


@router.delete("/meals/{meal_id}")
def delete_meal_log(
    meal_id: str,
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Delete a logged meal owned by the user and best-effort remove its private photo."""
    lookup = (
        supabase.table("meal_logs")
        .select("id, photo_path")
        .eq("id", meal_id)
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    if not lookup.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Meal log not found",
        )

    photo_path = lookup.data[0].get("photo_path")
    supabase.table("meal_logs").delete().eq("id", meal_id).eq("user_id", user_id).execute()

    if photo_path:
        still_referenced = (
            supabase.table("meal_logs")
            .select("id")
            .eq("user_id", user_id)
            .eq("photo_path", photo_path)
            .limit(1)
            .execute()
        )
        if not still_referenced.data:
            _remove_meal_photo_best_effort(photo_path)

    return {"deleted": True, "id": meal_id}


def _resolve_target_date(raw_date: str | None) -> date:
    """Parse an optional YYYY-MM-DD client date string or default to today."""
    if not raw_date or not raw_date.strip():
        return date.today()
    try:
        return date.fromisoformat(raw_date.strip())
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid target_date format. Expected YYYY-MM-DD.",
        ) from exc


@router.post("/meal-plan", response_model=MealPlanResponse)
def generate_meal_plan_endpoint(
    payload: MealPlanRequest,
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Generate a personalized meal, fruit, hydration, and grocery plan via Gemini 2.5 Pro."""
    resolved_date = _resolve_target_date(payload.target_date)

    profile_res = (
        supabase.table("profiles")
        .select(
            "goal, weight_kg, target_kcal, target_protein_g, target_carbs_g, target_fat_g, activity_level, gym_days_per_week"
        )
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    profile = profile_res.data[0] if profile_res.data else {}

    goal = str(profile.get("goal") or "recomp")
    weight_kg = (
        float(profile["weight_kg"])
        if profile.get("weight_kg") is not None
        else None
    )
    target_calories = int(profile.get("target_kcal") or 0) or 2200
    raw_target_protein = profile.get("target_protein_g")
    target_protein_g = (
        round(float(raw_target_protein), 1)
        if raw_target_protein is not None and float(raw_target_protein) > 0
        else 150.0
    )
    target_carbs_g = (
        round(float(profile["target_carbs_g"]), 1)
        if profile.get("target_carbs_g") is not None
        else None
    )
    target_fat_g = (
        round(float(profile["target_fat_g"]), 1)
        if profile.get("target_fat_g") is not None
        else None
    )

    remaining_calories = target_calories
    remaining_protein_g = target_protein_g
    logged_meals_today: list[dict[str, Any]] = []

    if payload.mode == "eat_next":
        meals_res = (
            supabase.table("meal_logs")
            .select("meal_name, kcal, protein_g, carbs_g, fat_g")
            .eq("user_id", user_id)
            .eq("logged_date", resolved_date.isoformat())
            .order("created_at", desc=True)
            .execute()
        )
        logged_meals_today = meals_res.data or []
        rollup = compute_daily_macro_summary(
            logged_meals_today,
            {
                "target_kcal": target_calories,
                "target_protein_g": target_protein_g,
                "target_carbs_g": target_carbs_g or 0.0,
                "target_fat_g": target_fat_g or 0.0,
            },
        )
        remaining_calories = int(rollup["remaining"]["kcal"])
        remaining_protein_g = round(float(rollup["remaining"]["protein_g"]), 1)

    try:
        return generate_meal_plan(
            mode=payload.mode,
            goal=goal,
            target_calories=target_calories,
            target_protein_g=target_protein_g,
            remaining_calories=remaining_calories,
            remaining_protein_g=remaining_protein_g,
            weight_kg=weight_kg,
            target_carbs_g=target_carbs_g,
            target_fat_g=target_fat_g,
            activity_level=profile.get("activity_level"),
            gym_days_per_week=profile.get("gym_days_per_week"),
            preferences=payload.preferences,
            logged_meals_today=logged_meals_today,
        )
    except MealPlanError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=exc.message,
        ) from exc
