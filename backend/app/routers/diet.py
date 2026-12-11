import logging
from datetime import date
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status

from app.db import supabase
from app.dependencies import get_current_user
from app.models.schemas import (
    DailyDietSummaryResponse,
    MealAnalysisResponse,
    MealLogCreateRequest,
    MealLogResponse,
)
from app.services.gemini_ai import MealAnalysisError, analyze_meal

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/diet", tags=["diet"])

MEAL_PHOTOS_BUCKET = "meal-photos"
SIGNED_URL_TTL_SECONDS = 3600
MAX_PHOTO_SIZE_BYTES = 8 * 1024 * 1024  # 8 MB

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

        image_bytes = await photo.read()
        if not image_bytes:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Uploaded image file is empty.",
            )
        if len(image_bytes) > MAX_PHOTO_SIZE_BYTES:
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail="Image exceeds the 8 MB maximum size limit.",
            )

        photo_path = f"{user_id}/{uuid4()}.{ext}"
        try:
            supabase.storage.from_(MEAL_PHOTOS_BUCKET).upload(
                path=photo_path,
                file=image_bytes,
                file_options={"content-type": mime_type},
            )
            photo_preview_url = _create_signed_photo_url(photo_path)
        except Exception as exc:
            logger.exception("Failed to upload meal photo to Supabase Storage.")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to store meal photo. Please try again.",
            ) from exc

    try:
        analysis = analyze_meal(
            description=cleaned_desc or None,
            image_bytes=image_bytes,
            image_mime_type=mime_type,
        )
    except MealAnalysisError as exc:
        raise HTTPException(
            status_code=exc.status_code,
            detail=exc.message,
        ) from exc

    return {
        **analysis,
        "photo_path": photo_path,
        "photo_preview_url": photo_preview_url,
        "source": "vision" if has_photo else "text",
    }


@router.post("/meals", response_model=MealLogResponse, status_code=status.HTTP_201_CREATED)
def create_meal_log(
    payload: MealLogCreateRequest,
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Save a confirmed meal entry into meal_logs."""
    photo_path = payload.photo_path.strip() if payload.photo_path else None
    if photo_path and not photo_path.startswith(f"{user_id}/"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid meal photo path.",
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
    if photo_path:
        try:
            supabase.storage.from_(MEAL_PHOTOS_BUCKET).remove([photo_path])
        except Exception:
            logger.warning("Best-effort photo removal failed for %s", photo_path)

    supabase.table("meal_logs").delete().eq("id", meal_id).eq("user_id", user_id).execute()
    return {"deleted": True, "id": meal_id}
