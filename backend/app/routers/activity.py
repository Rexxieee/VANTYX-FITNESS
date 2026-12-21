import secrets
from datetime import date, timedelta
from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status

from app.db import fetch_all_rows, supabase
from app.dependencies import get_current_user
from app.models.schemas import (
    ActivityLogRequest,
    ActivitySummaryResponse,
    ActivitySyncConfigResponse,
    ActivitySyncTokenRotateResponse,
    ActivityWebhookRequest,
    ActivityWebhookResponse,
    DailyActivityResponse,
    StepGoalResponse,
    StepGoalUpdateRequest,
)
from app.services.math_engine import estimate_activity_metrics

router = APIRouter(prefix="/api/activity", tags=["activity"])

DEFAULT_DAILY_STEP_GOAL = 8000


def _compute_activity_rollups(
    rows: list[dict[str, Any]],
    daily_step_goal: int,
    reference_date: date | None = None,
) -> tuple[dict[str, Any], int, int]:
    """Compute today's activity object, 7-day average steps, and goal streak days."""
    today_dt = reference_date or date.today()
    today_iso = today_dt.isoformat()
    yesterday_iso = (today_dt - timedelta(days=1)).isoformat()
    cutoff_7d_iso = (today_dt - timedelta(days=6)).isoformat()

    by_date: dict[str, dict[str, Any]] = {}
    for row in rows:
        d_str = str(row.get("activity_date") or "")[:10]
        if d_str:
            by_date[d_str] = row

    today_row = by_date.get(today_iso) or {
        "activity_date": today_iso,
        "steps": 0,
        "distance_km": 0.0,
        "active_kcal": 0,
        "active_minutes": 0,
        "source": "live_sensor",
    }

    recent_7d = [
        int(row.get("steps") or 0)
        for d_str, row in by_date.items()
        if cutoff_7d_iso <= d_str <= today_iso
    ]
    avg_7d_steps = round(sum(recent_7d) / len(recent_7d)) if recent_7d else 0

    streak_days = 0
    cursor: date | None = None
    if int((by_date.get(today_iso) or {}).get("steps") or 0) >= daily_step_goal:
        cursor = today_dt
    elif int((by_date.get(yesterday_iso) or {}).get("steps") or 0) >= daily_step_goal:
        cursor = today_dt - timedelta(days=1)

    while cursor is not None:
        entry = by_date.get(cursor.isoformat())
        if entry and int(entry.get("steps") or 0) >= daily_step_goal:
            streak_days += 1
            cursor -= timedelta(days=1)
        else:
            break

    return today_row, avg_7d_steps, streak_days


def _get_user_biometrics(user_id: str) -> tuple[float, float, int]:
    """Fetch weight_kg, height_cm, and daily_step_goal from profiles with safe defaults."""
    res = (
        supabase.table("profiles")
        .select("weight_kg, height_cm, daily_step_goal")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    row = res.data[0] if res.data else {}
    weight_kg = float(row.get("weight_kg") or 70.0)
    height_cm = float(row.get("height_cm") or 175.0)
    goal = int(row.get("daily_step_goal") or DEFAULT_DAILY_STEP_GOAL)
    return weight_kg, height_cm, goal


@router.get("/summary", response_model=ActivitySummaryResponse)
def get_activity_summary(
    days: int = Query(default=14, ge=1, le=90),
    target_date: date | None = Query(default=None),
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Return today's steps, daily goal, 7d average, uncapped streak, and daily history."""
    _, _, daily_step_goal = _get_user_biometrics(user_id)

    ref_date = target_date or date.today()
    ref_iso = ref_date.isoformat()
    history_cutoff = (ref_date - timedelta(days=days - 1)).isoformat()

    all_rows = fetch_all_rows(
        lambda: supabase.table("daily_activity")
        .select("*")
        .eq("user_id", user_id)
        .lte("activity_date", ref_iso)
        .order("activity_date", desc=False)
    )
    today_row, avg_7d_steps, streak_days = _compute_activity_rollups(
        all_rows,
        daily_step_goal=daily_step_goal,
        reference_date=ref_date,
    )
    history = [
        row
        for row in all_rows
        if history_cutoff <= str(row.get("activity_date") or "")[:10] <= ref_iso
    ]

    return {
        "today": today_row,
        "daily_step_goal": daily_step_goal,
        "avg_7d_steps": avg_7d_steps,
        "streak_days": streak_days,
        "history": history,
    }


@router.post("/log", response_model=DailyActivityResponse)
def log_activity(
    payload: ActivityLogRequest,
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Add to or set today's (or target date's) steps, distance, active burn, and active minutes."""
    resolved_date = (payload.activity_date or date.today()).isoformat()
    weight_kg, height_cm, _ = _get_user_biometrics(user_id)

    incoming = estimate_activity_metrics(
        steps=payload.steps,
        weight_kg=weight_kg,
        height_cm=height_cm,
        distance_km=payload.distance_km,
        active_kcal=payload.active_kcal,
    )
    incoming_minutes = max(0, int(payload.active_minutes or 0))

    existing_res = (
        supabase.table("daily_activity")
        .select("*")
        .eq("user_id", user_id)
        .eq("activity_date", resolved_date)
        .limit(1)
        .execute()
    )
    existing = existing_res.data[0] if existing_res.data else None

    if payload.mode == "add" and existing is not None:
        total_steps = int(existing.get("steps") or 0) + int(incoming["steps"])
        total_distance = round(
            float(existing.get("distance_km") or 0.0) + float(incoming["distance_km"]),
            2,
        )
        total_kcal = int(existing.get("active_kcal") or 0) + int(incoming["active_kcal"])
        total_minutes = int(existing.get("active_minutes") or 0) + incoming_minutes
    else:
        total_steps = int(incoming["steps"])
        total_distance = float(incoming["distance_km"])
        total_kcal = int(incoming["active_kcal"])
        total_minutes = incoming_minutes

    record = {
        "user_id": user_id,
        "activity_date": resolved_date,
        "steps": total_steps,
        "distance_km": total_distance,
        "active_kcal": total_kcal,
        "active_minutes": total_minutes,
        "source": payload.source,
    }
    upserted = (
        supabase.table("daily_activity")
        .upsert(record, on_conflict="user_id,activity_date")
        .execute()
    )
    if not upserted.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save activity log",
        )
    return upserted.data[0]


@router.put("/goal", response_model=StepGoalResponse)
def update_step_goal(
    payload: StepGoalUpdateRequest,
    user_id: str = Depends(get_current_user),
) -> dict[str, int]:
    """Update the authenticated user's daily step target in profiles."""
    updated = (
        supabase.table("profiles")
        .update({"daily_step_goal": payload.daily_step_goal})
        .eq("id", user_id)
        .execute()
    )
    if not updated.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profile not initialized",
        )
    return {"daily_step_goal": int(updated.data[0]["daily_step_goal"])}


@router.get("/sync-config", response_model=ActivitySyncConfigResponse)
def get_sync_config(
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Return (or lazily generate) the user's background Health webhook sync token."""
    res = (
        supabase.table("profiles")
        .select("id, daily_step_goal, activity_sync_token")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    if not res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profile not initialized",
        )

    row = res.data[0]
    token = row.get("activity_sync_token")
    if not token:
        token = secrets.token_hex(24)
        supabase.table("profiles").update({"activity_sync_token": token}).eq(
            "id", user_id
        ).execute()

    return {
        "sync_token": token,
        "daily_step_goal": int(row.get("daily_step_goal") or DEFAULT_DAILY_STEP_GOAL),
    }


@router.post("/sync-token/rotate", response_model=ActivitySyncTokenRotateResponse)
def rotate_sync_token(
    user_id: str = Depends(get_current_user),
) -> dict[str, str]:
    """Generate and persist a fresh 48-char hex background webhook sync token."""
    new_token = secrets.token_hex(24)
    updated = (
        supabase.table("profiles")
        .update({"activity_sync_token": new_token})
        .eq("id", user_id)
        .execute()
    )
    if not updated.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profile not initialized",
        )
    return {"sync_token": new_token}


@router.post("/webhook", response_model=ActivityWebhookResponse)
def ingest_activity_webhook(
    payload: ActivityWebhookRequest,
    x_sync_token: str | None = Header(default=None, alias="X-Sync-Token"),
) -> dict[str, Any]:
    """Header-authenticated endpoint for Apple Shortcuts / Android Health Connect background sync."""
    resolved_token = (x_sync_token or "").strip()
    if not resolved_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing activity sync token",
        )

    profile_res = (
        supabase.table("profiles")
        .select("id, weight_kg, height_cm")
        .eq("activity_sync_token", resolved_token)
        .limit(1)
        .execute()
    )
    if not profile_res.data:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid activity sync token",
        )

    owner = profile_res.data[0]
    user_id = str(owner["id"])
    weight_kg = float(owner.get("weight_kg") or 70.0)
    height_cm = float(owner.get("height_cm") or 175.0)
    resolved_date = (payload.activity_date or date.today()).isoformat()

    existing_res = (
        supabase.table("daily_activity")
        .select("*")
        .eq("user_id", user_id)
        .eq("activity_date", resolved_date)
        .limit(1)
        .execute()
    )
    existing = existing_res.data[0] if existing_res.data else None

    if payload.dry_run:
        return {
            "status": "synced",
            "activity_date": resolved_date,
            "steps": int(existing.get("steps") or 0) if existing else 0,
            "distance_km": round(float(existing.get("distance_km") or 0.0), 2)
            if existing
            else 0.0,
            "active_kcal": int(existing.get("active_kcal") or 0) if existing else 0,
            "source": str(existing.get("source") or payload.source)
            if existing
            else payload.source,
        }

    final_source = payload.source
    if existing is not None and not payload.force_set:
        existing_steps = int(existing.get("steps") or 0)
        if existing_steps >= payload.steps:
            # Keep the higher existing count and original source so stale syncs never regress data.
            final_steps = existing_steps
            final_distance = round(float(existing.get("distance_km") or 0.0), 2)
            final_kcal = int(existing.get("active_kcal") or 0)
            final_minutes = max(
                int(existing.get("active_minutes") or 0),
                int(payload.active_minutes or 0),
            )
            final_source = str(existing.get("source") or payload.source)
        else:
            computed = estimate_activity_metrics(
                steps=payload.steps,
                weight_kg=weight_kg,
                height_cm=height_cm,
                distance_km=payload.distance_km,
                active_kcal=payload.active_kcal,
            )
            final_steps = int(computed["steps"])
            final_distance = float(computed["distance_km"])
            final_kcal = int(computed["active_kcal"])
            final_minutes = max(
                int(existing.get("active_minutes") or 0),
                int(payload.active_minutes or 0),
            )
    else:
        computed = estimate_activity_metrics(
            steps=payload.steps,
            weight_kg=weight_kg,
            height_cm=height_cm,
            distance_km=payload.distance_km,
            active_kcal=payload.active_kcal,
        )
        final_steps = int(computed["steps"])
        final_distance = float(computed["distance_km"])
        final_kcal = int(computed["active_kcal"])
        final_minutes = max(0, int(payload.active_minutes or 0))

    record = {
        "user_id": user_id,
        "activity_date": resolved_date,
        "steps": final_steps,
        "distance_km": final_distance,
        "active_kcal": final_kcal,
        "active_minutes": final_minutes,
        "source": final_source,
    }
    upserted = (
        supabase.table("daily_activity")
        .upsert(record, on_conflict="user_id,activity_date")
        .execute()
    )
    if not upserted.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to ingest background activity sync",
        )

    return {
        "status": "synced",
        "activity_date": resolved_date,
        "steps": final_steps,
        "distance_km": final_distance,
        "active_kcal": final_kcal,
        "source": final_source,
    }
