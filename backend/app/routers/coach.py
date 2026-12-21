from datetime import date, timedelta
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.db import supabase
from app.dependencies import get_current_user
from app.models.schemas import (
    ApplyCheckinResponse,
    CoachChatRequest,
    CoachChatResponse,
    CoachMessageResponse,
    WeeklyCheckinResponse,
)
from app.services.checkin_engine import (
    apply_calorie_delta_to_targets,
    build_coach_context_snapshot,
    compute_weekly_metrics,
)
from app.services.gemini_ai import (
    CoachAIError,
    generate_coach_reply,
    generate_weekly_checkin_report,
)

router = APIRouter(prefix="/api/coach", tags=["coach"])


def _fetch_14d_user_data(
    user_id: str,
    reference_date: date | None = None,
) -> dict[str, Any]:
    """Fetch profile and recent training, nutrition, weigh-in, and check-in data."""
    ref_date = reference_date or date.today()
    cutoff_14d = (ref_date - timedelta(days=13)).isoformat()
    # Fetch 28 days of weigh-ins so latest-anchored 7d vs prior-7d windows stay intact
    # even when the user skipped weigh-ins over the last few days.
    weighin_cutoff = (ref_date - timedelta(days=27)).isoformat()

    profile_res = (
        supabase.table("profiles")
        .select("*")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    profile = profile_res.data[0] if profile_res.data else None

    templates_res = (
        supabase.table("workout_templates")
        .select("id, day_name, day_order, exercises")
        .eq("user_id", user_id)
        .eq("is_active", True)
        .order("day_order", desc=False)
        .execute()
    )
    templates = templates_res.data or []

    sessions_res = (
        supabase.table("workout_sessions")
        .select("id, session_date, day_name, duration_min, total_volume_kg, completed")
        .eq("user_id", user_id)
        .gte("session_date", cutoff_14d)
        .order("session_date", desc=True)
        .order("created_at", desc=True)
        .execute()
    )
    sessions = sessions_res.data or []

    session_ids = [s["id"] for s in sessions if s.get("completed")]
    recent_sets: list[dict[str, Any]] = []
    if session_ids:
        sets_res = (
            supabase.table("workout_sets")
            .select("session_id, exercise_name, weight_kg, reps, est_1rm, is_pr")
            .eq("user_id", user_id)
            .in_("session_id", session_ids)
            .execute()
        )
        recent_sets = sets_res.data or []

    meals_res = (
        supabase.table("meal_logs")
        .select("logged_date, meal_name, kcal, protein_g, carbs_g, fat_g")
        .eq("user_id", user_id)
        .gte("logged_date", cutoff_14d)
        .order("logged_date", desc=False)
        .execute()
    )
    meal_logs = meals_res.data or []

    weighins_res = (
        supabase.table("daily_weighins")
        .select("id, weigh_date, weight_kg")
        .eq("user_id", user_id)
        .gte("weigh_date", weighin_cutoff)
        .order("weigh_date", desc=False)
        .execute()
    )
    weighins = weighins_res.data or []

    checkin_res = (
        supabase.table("weekly_checkins")
        .select("*")
        .eq("user_id", user_id)
        .order("week_start_date", desc=True)
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    latest_checkin = checkin_res.data[0] if checkin_res.data else None

    daily_activity: list[dict[str, Any]] = []
    try:
        activity_res = (
            supabase.table("daily_activity")
            .select("activity_date, steps, distance_km, active_kcal, active_minutes, source")
            .eq("user_id", user_id)
            .gte("activity_date", cutoff_14d)
            .order("activity_date", desc=False)
            .execute()
        )
        daily_activity = activity_res.data or []
    except Exception:
        daily_activity = []

    return {
        "profile": profile,
        "templates": templates,
        "sessions": sessions,
        "recent_sets": recent_sets,
        "meal_logs": meal_logs,
        "weighins": weighins,
        "latest_checkin": latest_checkin,
        "daily_activity": daily_activity,
    }


@router.get("/messages", response_model=list[CoachMessageResponse])
def list_coach_messages(
    limit: int = Query(default=40, ge=1, le=100),
    user_id: str = Depends(get_current_user),
) -> list[dict[str, Any]]:
    """Return the user's recent coach conversation messages ordered chronologically."""
    res = (
        supabase.table("coach_messages")
        .select("*")
        .eq("user_id", user_id)
        .order("created_at", desc=True)
        .limit(limit)
        .execute()
    )
    rows = res.data or []
    rows.reverse()
    return rows


@router.post("/chat", response_model=CoachChatResponse)
def send_coach_chat(
    payload: CoachChatRequest,
    target_date: date | None = Query(default=None),
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Send a message to VANTYX Coach with full 14-day live context and persist both turns."""
    user_text = payload.message.strip()
    if not user_text:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Message cannot be empty.",
        )

    ref_date = target_date or date.today()
    data = _fetch_14d_user_data(user_id, reference_date=ref_date)
    context_snapshot = build_coach_context_snapshot(
        profile=data["profile"],
        templates=data["templates"],
        sessions=data["sessions"],
        recent_sets=data["recent_sets"],
        meal_logs=data["meal_logs"],
        weighins=data["weighins"],
        latest_checkin=data["latest_checkin"],
        daily_activity=data["daily_activity"],
        reference_date=ref_date,
    )

    history_res = (
        supabase.table("coach_messages")
        .select("role, content, created_at")
        .eq("user_id", user_id)
        .order("created_at", desc=True)
        .limit(10)
        .execute()
    )
    recent_history = list(reversed(history_res.data or []))

    saved_user_res = (
        supabase.table("coach_messages")
        .insert({"user_id": user_id, "role": "user", "content": user_text})
        .execute()
    )
    if not saved_user_res.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save user message",
        )
    user_msg = saved_user_res.data[0]

    def _rollback_user_msg() -> None:
        try:
            supabase.table("coach_messages").delete().eq("id", user_msg["id"]).eq(
                "user_id", user_id
            ).execute()
        except Exception:
            pass

    try:
        reply_text = generate_coach_reply(
            user_message=user_text,
            context_snapshot=context_snapshot,
            recent_history=recent_history,
        )
    except CoachAIError as exc:
        _rollback_user_msg()
        raise HTTPException(
            status_code=exc.status_code,
            detail=exc.message,
        ) from exc
    except Exception:
        _rollback_user_msg()
        raise

    try:
        saved_assistant_res = (
            supabase.table("coach_messages")
            .insert({"user_id": user_id, "role": "assistant", "content": reply_text})
            .execute()
        )
    except Exception:
        _rollback_user_msg()
        raise

    if not saved_assistant_res.data:
        _rollback_user_msg()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save assistant reply",
        )
    assistant_msg = saved_assistant_res.data[0]

    return {
        "user_message": user_msg,
        "assistant_message": assistant_msg,
    }


@router.delete("/messages")
def clear_coach_messages(
    user_id: str = Depends(get_current_user),
) -> dict[str, bool]:
    """Clear the authenticated user's coach message thread."""
    supabase.table("coach_messages").delete().eq("user_id", user_id).execute()
    return {"cleared": True}


@router.get("/checkins", response_model=list[WeeklyCheckinResponse])
def list_weekly_checkins(
    limit: int = Query(default=8, ge=1, le=52),
    user_id: str = Depends(get_current_user),
) -> list[dict[str, Any]]:
    """Return past weekly check-ins ordered newest first."""
    res = (
        supabase.table("weekly_checkins")
        .select("*")
        .eq("user_id", user_id)
        .order("week_start_date", desc=True)
        .order("created_at", desc=True)
        .limit(limit)
        .execute()
    )
    return res.data or []


@router.post("/checkins/generate", response_model=WeeklyCheckinResponse)
def generate_weekly_checkin(
    target_date: date | None = Query(default=None),
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Compute deterministic weekly metrics, generate coaching narrative, and upsert check-in."""
    ref_date = target_date or date.today()
    data = _fetch_14d_user_data(user_id, reference_date=ref_date)
    profile = data["profile"]
    if not profile:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Initialize your profile calibration before running a weekly check-in.",
        )

    goal = str(profile.get("goal") or "recomp")
    target_protein_g = int(profile.get("target_protein_g") or 0)
    workouts_planned = int(profile.get("gym_days_per_week") or len(data["templates"]) or 4)

    metrics = compute_weekly_metrics(
        goal=goal,
        target_protein_g=target_protein_g,
        workouts_planned=workouts_planned,
        weighins=data["weighins"],
        meal_logs=data["meal_logs"],
        sessions=data["sessions"],
        reference_date=ref_date,
    )
    week_start_iso = metrics["week_start_date"].isoformat()

    # Re-running in the same week updates the row (unique user_id + week_start_date).
    # If this week's adjustment was already applied, keep it locked so it can't be applied twice.
    existing_res = (
        supabase.table("weekly_checkins")
        .select("id, applied, recommended_kcal_delta")
        .eq("user_id", user_id)
        .eq("week_start_date", week_start_iso)
        .limit(1)
        .execute()
    )
    existing = existing_res.data[0] if existing_res.data else None
    already_applied = bool(existing and existing.get("applied"))
    if already_applied and existing is not None:
        applied_delta = int(existing.get("recommended_kcal_delta") or 0)
        metrics["recommended_kcal_delta"] = applied_delta
        metrics["adjustment_reason"] = (
            f"This week's {applied_delta:+d} kcal adjustment is already applied to your "
            "targets. Hold the new targets and reassess next week."
        )

    context_snapshot = build_coach_context_snapshot(
        profile=profile,
        templates=data["templates"],
        sessions=data["sessions"],
        recent_sets=data["recent_sets"],
        meal_logs=data["meal_logs"],
        weighins=data["weighins"],
        latest_checkin=data["latest_checkin"],
        daily_activity=data["daily_activity"],
        reference_date=ref_date,
    )

    ai_report = generate_weekly_checkin_report(
        metrics=metrics,
        profile=profile,
        context_snapshot=context_snapshot,
    )

    record = {
        "user_id": user_id,
        "week_start_date": week_start_iso,
        "avg_weight_kg": metrics["avg_weight_kg"],
        "prev_avg_weight_kg": metrics["prev_avg_weight_kg"],
        "workouts_completed": metrics["workouts_completed"],
        "workouts_planned": metrics["workouts_planned"],
        "protein_adherence_pct": metrics["protein_adherence_pct"],
        "recommended_kcal_delta": metrics["recommended_kcal_delta"],
        "applied": already_applied,
        "ai_report": ai_report,
    }

    upserted = (
        supabase.table("weekly_checkins")
        .upsert(record, on_conflict="user_id,week_start_date")
        .execute()
    )
    if not upserted.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save weekly check-in",
        )
    return upserted.data[0]


@router.post("/checkins/{checkin_id}/apply", response_model=ApplyCheckinResponse)
def apply_weekly_checkin(
    checkin_id: str,
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Apply a weekly check-in's deterministic calorie adjustment to the user's profile targets."""
    checkin_res = (
        supabase.table("weekly_checkins")
        .select("*")
        .eq("id", checkin_id)
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    if not checkin_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Weekly check-in not found",
        )
    checkin = checkin_res.data[0]
    if bool(checkin.get("applied")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This weekly check-in adjustment has already been applied.",
        )

    profile_res = (
        supabase.table("profiles")
        .select("*")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    if not profile_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Profile not initialized",
        )
    profile = profile_res.data[0]

    new_targets = apply_calorie_delta_to_targets(
        target_kcal=int(profile.get("target_kcal") or 1500),
        target_protein_g=int(profile.get("target_protein_g") or 0),
        target_fat_g=int(profile.get("target_fat_g") or 0),
        delta=int(checkin.get("recommended_kcal_delta") or 0),
    )

    # Atomically claim the check-in first (applied: false -> true) so a double-tap or
    # concurrent request can never add the same calorie delta to the profile twice.
    updated_checkin_res = (
        supabase.table("weekly_checkins")
        .update({"applied": True})
        .eq("id", checkin_id)
        .eq("user_id", user_id)
        .eq("applied", False)
        .execute()
    )
    if not updated_checkin_res.data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This weekly check-in adjustment has already been applied.",
        )

    def _release_claim() -> None:
        supabase.table("weekly_checkins").update({"applied": False}).eq(
            "id", checkin_id
        ).eq("user_id", user_id).execute()

    try:
        updated_profile_res = (
            supabase.table("profiles")
            .update(
                {
                    "target_kcal": new_targets["target_kcal"],
                    "target_carbs_g": new_targets["target_carbs_g"],
                }
            )
            .eq("id", user_id)
            .execute()
        )
    except Exception:
        _release_claim()
        raise
    if not updated_profile_res.data:
        _release_claim()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update profile targets",
        )

    return {
        "checkin": updated_checkin_res.data[0],
        "profile": updated_profile_res.data[0],
    }
