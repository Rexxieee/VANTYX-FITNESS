import logging
from datetime import date, timedelta
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.concurrency import run_in_threadpool

from app.db import fetch_all_rows, supabase
from app.dependencies import get_current_user
from app.models.schemas import (
    ProgressPhotoResponse,
    StrengthProgressResponse,
    WeighInCreateRequest,
    WeighInLogResponse,
    WeighInSummaryResponse,
)
from app.services.math_engine import (
    aggregate_strength_progression,
    calculate_rolling_weight_series,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/progress", tags=["progress"])

PROGRESS_PHOTOS_BUCKET = "progress-photos"
SIGNED_URL_TTL_SECONDS = 3600
MAX_PROGRESS_PHOTO_BYTES = 10 * 1024 * 1024  # 10 MB
UPLOAD_READ_CHUNK_BYTES = 64 * 1024  # 64 KB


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
                detail="Image exceeds the 10 MB maximum size limit.",
            )
        chunks.append(chunk)
    return b"".join(chunks)


def _remove_progress_photo_best_effort(storage_path: str) -> None:
    try:
        supabase.storage.from_(PROGRESS_PHOTOS_BUCKET).remove([storage_path])
    except Exception:
        logger.warning("Best-effort progress photo removal failed for %s", storage_path)

VALID_POSE_TAGS = {"front", "side", "back", "other"}

ALLOWED_IMAGE_MIME_TO_EXT: dict[str, str] = {
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/heic": "heic",
    "image/heif": "heif",
}


def _create_signed_progress_url(storage_path: str | None) -> str | None:
    """Generate a short-lived signed URL for a private progress-photos object."""
    if not storage_path:
        return None
    try:
        res = supabase.storage.from_(PROGRESS_PHOTOS_BUCKET).create_signed_url(
            storage_path,
            SIGNED_URL_TTL_SECONDS,
        )
        if isinstance(res, dict):
            return (
                res.get("signedURL")
                or res.get("signedUrl")
                or res.get("signed_url")
            )
    except Exception:
        logger.warning("Failed to sign progress photo URL for path %s", storage_path)
    return None


def _fetch_weighin_summary(
    user_id: str,
    days: int = 90,
    target_date: date | None = None,
) -> dict[str, Any]:
    ref_date = target_date or date.today()
    visible_cutoff = (ref_date - timedelta(days=days - 1)).isoformat()
    # Fetch 6 extra preceding days so the earliest visible points have a full 7-day rolling window.
    fetch_cutoff = (ref_date - timedelta(days=days - 1 + 6)).isoformat()
    res = (
        supabase.table("daily_weighins")
        .select("id, weigh_date, weight_kg")
        .eq("user_id", user_id)
        .gte("weigh_date", fetch_cutoff)
        .order("weigh_date", desc=False)
        .execute()
    )
    series = calculate_rolling_weight_series(res.data or [], window_days=7)
    visible_points = [
        pt for pt in series["points"] if pt["weigh_date"] >= visible_cutoff
    ]
    if not visible_points:
        return {
            "points": [],
            "latest_weight_kg": None,
            "current_7d_avg_kg": None,
            "prev_7d_avg_kg": None,
            "weekly_delta_kg": None,
        }
    return {
        **series,
        "points": visible_points,
    }


@router.get("/weighins", response_model=WeighInSummaryResponse)
def get_weighins(
    days: int = Query(default=90, ge=1, le=365),
    target_date: date | None = Query(default=None),
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Return daily weigh-ins over the requested window with deterministic 7-day rolling averages."""
    return _fetch_weighin_summary(user_id=user_id, days=days, target_date=target_date)


@router.post("/weighins", response_model=WeighInLogResponse, status_code=status.HTTP_201_CREATED)
def log_weighin(
    payload: WeighInCreateRequest,
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Upsert a daily weigh-in without altering profile calorie targets."""
    resolved_date = payload.weigh_date or date.today()
    record = {
        "user_id": user_id,
        "weigh_date": resolved_date.isoformat(),
        "weight_kg": round(float(payload.weight_kg), 2),
    }

    upserted = (
        supabase.table("daily_weighins")
        .upsert(record, on_conflict="user_id,weigh_date")
        .execute()
    )
    if not upserted.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save weigh-in",
        )

    summary = _fetch_weighin_summary(user_id=user_id, days=90, target_date=resolved_date)
    return {
        "weighin": upserted.data[0],
        "summary": summary,
    }


@router.delete("/weighins/{weighin_id}")
def delete_weighin(
    weighin_id: str,
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Delete a daily weigh-in owned by the authenticated user."""
    deleted = (
        supabase.table("daily_weighins")
        .delete()
        .eq("id", weighin_id)
        .eq("user_id", user_id)
        .execute()
    )
    if not deleted.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Weigh-in not found",
        )
    return {"deleted": True, "id": weighin_id}


@router.get("/strength", response_model=StrengthProgressResponse)
def get_strength_progress(
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Aggregate per-exercise e1RM progression curves and all-time PRs from completed workout_sets."""
    completed_sessions = fetch_all_rows(
        lambda: supabase.table("workout_sessions")
        .select("id, session_date")
        .eq("user_id", user_id)
        .eq("completed", True)
        .order("session_date", desc=False)
        .order("id", desc=False)
    )
    session_dates: dict[str, str] = {
        str(row["id"]): str(row["session_date"])
        for row in completed_sessions
    }
    if not session_dates:
        return {
            "exercises": [],
            "total_prs": 0,
            "total_sessions_with_sets": 0,
        }

    raw_sets = fetch_all_rows(
        lambda: supabase.table("workout_sets")
        .select("id, session_id, exercise_name, weight_kg, reps, est_1rm, is_pr, created_at")
        .eq("user_id", user_id)
        .order("created_at", desc=False)
        .order("id", desc=False)
    )

    enriched_sets: list[dict[str, Any]] = []
    session_ids_with_sets: set[str] = set()
    total_prs = 0

    for row in raw_sets:
        sid = str(row["session_id"])
        s_date = session_dates.get(sid)
        if not s_date:
            continue
        session_ids_with_sets.add(sid)
        if row.get("is_pr"):
            total_prs += 1

        enriched_sets.append(
            {
                "exercise_name": row["exercise_name"],
                "session_date": s_date,
                "weight_kg": row["weight_kg"],
                "reps": row["reps"],
                "est_1rm": row.get("est_1rm"),
                "is_pr": row.get("is_pr", False),
            }
        )

    exercises = aggregate_strength_progression(enriched_sets)
    return {
        "exercises": exercises,
        "total_prs": total_prs,
        "total_sessions_with_sets": len(session_ids_with_sets),
    }


@router.get("/photos", response_model=list[ProgressPhotoResponse])
def list_progress_photos(
    pose_tag: str | None = Query(default=None),
    user_id: str = Depends(get_current_user),
) -> list[dict[str, Any]]:
    """List private progress photos with fresh signed URLs, optionally filtered by pose."""
    normalized_pose = pose_tag.strip().lower() if pose_tag and pose_tag.strip() else None
    if normalized_pose is not None and normalized_pose not in VALID_POSE_TAGS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid pose_tag. Must be one of: front, side, back, other.",
        )

    query = (
        supabase.table("progress_photos")
        .select("*")
        .eq("user_id", user_id)
    )
    if normalized_pose:
        query = query.eq("pose_tag", normalized_pose)

    res = (
        query.order("photo_date", desc=True)
        .order("created_at", desc=True)
        .execute()
    )
    rows = res.data or []

    return [
        {
            **row,
            "photo_url": _create_signed_progress_url(row.get("storage_path")),
        }
        for row in rows
    ]


@router.post("/photos", response_model=ProgressPhotoResponse, status_code=status.HTTP_201_CREATED)
async def upload_progress_photo(
    photo: UploadFile = File(...),
    pose_tag: str = Form(default="front"),
    photo_date: date | None = Form(default=None),
    weight_kg_snapshot: float | None = Form(default=None),
    notes: str | None = Form(default=None),
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Upload a private physique progress photo and return it with a signed URL."""
    normalized_pose = pose_tag.strip().lower()
    if normalized_pose not in VALID_POSE_TAGS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid pose_tag. Must be one of: front, side, back, other.",
        )

    raw_mime = (photo.content_type or "").lower().strip()
    if raw_mime not in ALLOWED_IMAGE_MIME_TO_EXT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Upload JPEG, PNG, WebP, or HEIC.",
        )
    mime_type = "image/jpeg" if raw_mime == "image/jpg" else raw_mime
    ext = ALLOWED_IMAGE_MIME_TO_EXT[raw_mime]

    image_bytes = await _read_upload_limited(photo, MAX_PROGRESS_PHOTO_BYTES)
    if not image_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image file is empty.",
        )

    resolved_weight = weight_kg_snapshot
    if resolved_weight is not None and resolved_weight <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="weight_kg_snapshot must be greater than 0.",
        )

    def _persist_progress_photo() -> dict[str, Any]:
        nonlocal resolved_weight
        if resolved_weight is None:
            latest_weighin = (
                supabase.table("daily_weighins")
                .select("weight_kg")
                .eq("user_id", user_id)
                .order("weigh_date", desc=True)
                .limit(1)
                .execute()
            )
            if latest_weighin.data and latest_weighin.data[0].get("weight_kg") is not None:
                resolved_weight = float(latest_weighin.data[0]["weight_kg"])
            else:
                profile_res = (
                    supabase.table("profiles")
                    .select("weight_kg")
                    .eq("id", user_id)
                    .limit(1)
                    .execute()
                )
                if profile_res.data and profile_res.data[0].get("weight_kg") is not None:
                    resolved_weight = float(profile_res.data[0]["weight_kg"])

        storage_path = f"{user_id}/{uuid4()}.{ext}"
        try:
            supabase.storage.from_(PROGRESS_PHOTOS_BUCKET).upload(
                path=storage_path,
                file=image_bytes,
                file_options={"content-type": mime_type},
            )
        except Exception as exc:
            logger.exception("Failed to upload progress photo to Supabase Storage.")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to store progress photo. Please try again.",
            ) from exc

        record = {
            "user_id": user_id,
            "photo_date": (photo_date or date.today()).isoformat(),
            "pose_tag": normalized_pose,
            "storage_path": storage_path,
            "weight_kg_snapshot": round(resolved_weight, 2) if resolved_weight is not None else None,
            "notes": notes.strip() if notes and notes.strip() else None,
        }

        try:
            inserted = supabase.table("progress_photos").insert(record).execute()
        except Exception:
            _remove_progress_photo_best_effort(storage_path)
            raise

        if not inserted.data:
            _remove_progress_photo_best_effort(storage_path)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Failed to save progress photo record",
            )

        saved = inserted.data[0]
        return {
            **saved,
            "photo_url": _create_signed_progress_url(saved.get("storage_path")),
        }

    return await run_in_threadpool(_persist_progress_photo)


@router.delete("/photos/{photo_id}")
def delete_progress_photo(
    photo_id: str,
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Delete a progress photo owned by the user and best-effort remove its storage object."""
    lookup = (
        supabase.table("progress_photos")
        .select("id, storage_path")
        .eq("id", photo_id)
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    if not lookup.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Progress photo not found",
        )

    storage_path = lookup.data[0].get("storage_path")
    supabase.table("progress_photos").delete().eq("id", photo_id).eq("user_id", user_id).execute()
    if storage_path:
        _remove_progress_photo_best_effort(storage_path)
    return {"deleted": True, "id": photo_id}
