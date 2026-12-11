from datetime import date, timedelta
from typing import Any

from fastapi import APIRouter, Depends, Query

from app.db import supabase
from app.dependencies import get_current_user
from app.models.schemas import ReminderStatusResponse
from app.services.reminder_engine import evaluate_reminder_status

router = APIRouter(prefix="/api/reminders", tags=["reminders"])


@router.get("/status", response_model=ReminderStatusResponse)
def get_reminder_status(
    target_date: date | None = Query(default=None),
    local_hour: int | None = Query(default=None, ge=0, le=23),
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Evaluate whether today's workout, weigh-in, protein, and weekly check-in have been started."""
    resolved_date = target_date or date.today()
    resolved_iso = resolved_date.isoformat()
    week_start_iso = (
        resolved_date - timedelta(days=resolved_date.weekday())
    ).isoformat()

    profile_res = (
        supabase.table("profiles")
        .select("target_protein_g")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    profile = profile_res.data[0] if profile_res.data else None

    sessions_res = (
        supabase.table("workout_sessions")
        .select("id, session_date, completed")
        .eq("user_id", user_id)
        .eq("session_date", resolved_iso)
        .execute()
    )

    weighins_res = (
        supabase.table("daily_weighins")
        .select("id, weigh_date")
        .eq("user_id", user_id)
        .eq("weigh_date", resolved_iso)
        .execute()
    )

    meals_res = (
        supabase.table("meal_logs")
        .select("id, logged_date, protein_g")
        .eq("user_id", user_id)
        .eq("logged_date", resolved_iso)
        .execute()
    )

    checkins_res = (
        supabase.table("weekly_checkins")
        .select("id, week_start_date")
        .eq("user_id", user_id)
        .eq("week_start_date", week_start_iso)
        .limit(1)
        .execute()
    )

    return evaluate_reminder_status(
        sessions=sessions_res.data or [],
        weighins=weighins_res.data or [],
        meal_logs=meals_res.data or [],
        weekly_checkins=checkins_res.data or [],
        profile=profile,
        target_date=resolved_date,
        local_hour=local_hour,
    )
