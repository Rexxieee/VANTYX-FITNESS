from datetime import date
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status

from app.db import fetch_all_rows, supabase
from app.dependencies import get_current_user
from app.models.schemas import (
    ActiveWorkoutSessionResponse,
    CompleteSessionRequest,
    CompleteSessionResponse,
    ExerciseTargetResponse,
    GenerateSplitRequest,
    GenerateSplitResponse,
    WorkoutHistoryItemResponse,
    WorkoutSessionCreateRequest,
    WorkoutSessionResponse,
    WorkoutSetCreateRequest,
    WorkoutSetResponse,
    WorkoutTemplateResponse,
)
from app.services.gemini_ai import generate_workout_split
from app.services.math_engine import calculate_epley_1rm, calculate_next_target

router = APIRouter(prefix="/api/workouts", tags=["workouts"])


def evaluate_is_pr(
    est_1rm: float,
    weight_kg: float,
    prev_max_1rm: float | None,
) -> bool:
    """Deterministically determine whether a logged set establishes a new 1RM PR."""
    if prev_max_1rm is None:
        return weight_kg > 0
    return est_1rm > prev_max_1rm


def calculate_session_volume(sets: list[dict[str, Any]]) -> float:
    """Compute total session volume in kg rounded to 2 decimal places."""
    return round(
        sum(float(s["weight_kg"]) * int(s["reps"]) for s in sets),
        2,
    )


def count_session_prs(sets: list[dict[str, Any]]) -> int:
    """Count the number of PR sets logged in a session."""
    return sum(1 for s in sets if bool(s.get("is_pr")))


@router.get("/templates", response_model=list[WorkoutTemplateResponse])
def list_templates(user_id: str = Depends(get_current_user)) -> list[dict]:
    """Return active workout templates for the authenticated user ordered by day_order."""
    response = (
        supabase.table("workout_templates")
        .select("*")
        .eq("user_id", user_id)
        .eq("is_active", True)
        .order("day_order", desc=False)
        .execute()
    )
    return response.data or []


@router.post("/generate-split", response_model=GenerateSplitResponse)
def create_workout_split(
    payload: GenerateSplitRequest,
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Generate a new workout split via Gemini (or deterministic fallback) and replace active templates."""
    generated_templates, used_fallback = generate_workout_split(
        gym_days_per_week=payload.gym_days_per_week,
        goal=payload.goal,
        equipment=payload.equipment,
        experience_level=payload.experience_level,
        focus_notes=payload.focus_notes,
    )

    existing_active = (
        supabase.table("workout_templates")
        .select("id")
        .eq("user_id", user_id)
        .eq("is_active", True)
        .execute()
    )
    old_active_ids = [row["id"] for row in (existing_active.data or [])]

    records = [
        {
            "user_id": user_id,
            "day_name": tpl["day_name"],
            "day_order": tpl["day_order"],
            "is_active": True,
            "exercises": tpl["exercises"],
        }
        for tpl in generated_templates
    ]

    inserted = supabase.table("workout_templates").insert(records).execute()
    if not inserted.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to save generated workout templates",
        )

    if old_active_ids:
        (
            supabase.table("workout_templates")
            .update({"is_active": False})
            .eq("user_id", user_id)
            .in_("id", old_active_ids)
            .execute()
        )

    templates = sorted(inserted.data, key=lambda row: row["day_order"])
    return {
        "templates": templates,
        "used_fallback": used_fallback,
    }


@router.get(
    "/templates/{template_id}/targets",
    response_model=list[ExerciseTargetResponse],
)
def get_template_targets(
    template_id: str,
    user_id: str = Depends(get_current_user),
) -> list[dict[str, Any]]:
    """Compute double-progression targets and all-time e1RM PRs for each exercise in a template."""
    tpl_res = (
        supabase.table("workout_templates")
        .select("*")
        .eq("id", template_id)
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    if not tpl_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workout template not found",
        )

    template = tpl_res.data[0]
    exercises: list[dict[str, Any]] = template.get("exercises") or []
    if not exercises:
        return []

    exercise_names = list({ex["name"] for ex in exercises})

    completed_sessions = fetch_all_rows(
        lambda: supabase.table("workout_sessions")
        .select("id")
        .eq("user_id", user_id)
        .eq("completed", True)
        .order("session_date", desc=True)
        .order("created_at", desc=True)
        .order("id", desc=True)
    )
    completed_rank: dict[str, int] = {
        row["id"]: idx for idx, row in enumerate(completed_sessions)
    }

    all_sets = fetch_all_rows(
        lambda: supabase.table("workout_sets")
        .select("id, session_id, exercise_name, set_number, weight_kg, reps, rpe, est_1rm")
        .eq("user_id", user_id)
        .in_("exercise_name", exercise_names)
        .order("set_number", desc=False)
        .order("id", desc=False)
    )

    sets_by_exercise: dict[str, list[dict[str, Any]]] = {}
    for row in all_sets:
        sets_by_exercise.setdefault(row["exercise_name"], []).append(row)

    enriched: list[dict[str, Any]] = []
    for ex in exercises:
        ex_name = ex["name"]
        ex_sets = sets_by_exercise.get(ex_name, [])

        pr_values = [
            float(s["est_1rm"])
            for s in ex_sets
            if s.get("est_1rm") is not None and float(s["est_1rm"]) > 0
        ]
        current_pr_1rm = round(max(pr_values), 2) if pr_values else None

        completed_ex_sets = [
            s for s in ex_sets if s["session_id"] in completed_rank
        ]
        previous_sets: list[dict[str, Any]] = []
        if completed_ex_sets:
            latest_session_id = min(
                {s["session_id"] for s in completed_ex_sets},
                key=lambda sid: completed_rank[sid],
            )
            previous_sets = sorted(
                [s for s in completed_ex_sets if s["session_id"] == latest_session_id],
                key=lambda s: int(s["set_number"]),
            )

        target = calculate_next_target(
            last_sets=previous_sets,
            target_sets=int(ex["target_sets"]),
            min_reps=int(ex["min_reps"]),
            max_reps=int(ex["max_reps"]),
            is_lower_body=bool(ex.get("is_lower_body", False)),
        )

        enriched.append(
            {
                "exercise": ex,
                "previous_sets": [
                    {
                        "set_number": int(s["set_number"]),
                        "weight_kg": float(s["weight_kg"]),
                        "reps": int(s["reps"]),
                        "rpe": float(s["rpe"]) if s.get("rpe") is not None else None,
                        "est_1rm": (
                            float(s["est_1rm"])
                            if s.get("est_1rm") is not None
                            else None
                        ),
                    }
                    for s in previous_sets
                ],
                "target": target,
                "current_pr_1rm": current_pr_1rm,
            }
        )

    return enriched


@router.get("/sessions/active", response_model=ActiveWorkoutSessionResponse | None)
def get_active_session(
    user_id: str = Depends(get_current_user),
) -> dict[str, Any] | None:
    """Return the user's current in-progress workout session with its logged sets, if any."""
    session_res = (
        supabase.table("workout_sessions")
        .select("*")
        .eq("user_id", user_id)
        .eq("completed", False)
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    if not session_res.data:
        return None

    session = session_res.data[0]
    sets_res = (
        supabase.table("workout_sets")
        .select("*")
        .eq("session_id", session["id"])
        .eq("user_id", user_id)
        .order("created_at", desc=False)
        .order("set_number", desc=False)
        .execute()
    )
    return {
        **session,
        "sets": sets_res.data or [],
    }


@router.post(
    "/sessions",
    response_model=WorkoutSessionResponse,
    status_code=status.HTTP_201_CREATED,
)
def start_session(
    payload: WorkoutSessionCreateRequest,
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Start a new in-progress workout session (or resume an already-active one)."""
    existing_active = (
        supabase.table("workout_sessions")
        .select("*")
        .eq("user_id", user_id)
        .eq("completed", False)
        .order("created_at", desc=True)
        .limit(1)
        .execute()
    )
    if existing_active.data:
        return existing_active.data[0]

    if payload.template_id:
        tpl_check = (
            supabase.table("workout_templates")
            .select("id")
            .eq("id", payload.template_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        if not tpl_check.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Workout template not found",
            )

    record = {
        "user_id": user_id,
        "template_id": payload.template_id,
        "session_date": (payload.session_date or date.today()).isoformat(),
        "day_name": payload.day_name.strip(),
        "total_volume_kg": 0,
        "completed": False,
    }
    response = supabase.table("workout_sessions").insert(record).execute()
    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to start workout session",
        )
    return response.data[0]


@router.post(
    "/sessions/{session_id}/sets",
    response_model=WorkoutSetResponse,
    status_code=status.HTTP_201_CREATED,
)
def log_set(
    session_id: str,
    payload: WorkoutSetCreateRequest,
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Log a set with deterministic Epley 1RM and PR detection."""
    session_check = (
        supabase.table("workout_sessions")
        .select("id")
        .eq("id", session_id)
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    if not session_check.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workout session not found",
        )

    exercise_name = payload.exercise_name.strip()
    est_1rm = calculate_epley_1rm(payload.weight_kg, payload.reps)

    best_res = (
        supabase.table("workout_sets")
        .select("est_1rm")
        .eq("user_id", user_id)
        .eq("exercise_name", exercise_name)
        .not_.is_("est_1rm", "null")
        .order("est_1rm", desc=True, nullsfirst=False)
        .limit(1)
        .execute()
    )
    prev_max: float | None = None
    if best_res.data and best_res.data[0].get("est_1rm") is not None:
        prev_max = float(best_res.data[0]["est_1rm"])

    is_pr = evaluate_is_pr(
        est_1rm=est_1rm,
        weight_kg=payload.weight_kg,
        prev_max_1rm=prev_max,
    )

    record = {
        "user_id": user_id,
        "session_id": session_id,
        "exercise_name": exercise_name,
        "set_number": payload.set_number,
        "weight_kg": payload.weight_kg,
        "reps": payload.reps,
        "rpe": payload.rpe,
        "est_1rm": est_1rm,
        "is_pr": is_pr,
    }
    inserted = supabase.table("workout_sets").insert(record).execute()
    if not inserted.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to log workout set",
        )
    return inserted.data[0]


@router.delete("/sets/{set_id}")
def delete_set(
    set_id: str,
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Delete a logged workout set owned by the authenticated user."""
    response = (
        supabase.table("workout_sets")
        .delete()
        .eq("id", set_id)
        .eq("user_id", user_id)
        .execute()
    )
    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workout set not found",
        )
    return {"deleted": True, "id": set_id}


@router.delete("/sessions/{session_id}")
def discard_session(
    session_id: str,
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Discard an in-progress (incomplete) workout session owned by the authenticated user."""
    lookup = (
        supabase.table("workout_sessions")
        .select("id, completed")
        .eq("id", session_id)
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    if not lookup.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workout session not found",
        )
    if bool(lookup.data[0].get("completed")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Completed sessions cannot be discarded.",
        )

    supabase.table("workout_sessions").delete().eq("id", session_id).eq(
        "user_id", user_id
    ).eq("completed", False).execute()
    return {"deleted": True, "id": session_id}


@router.post("/sessions/{session_id}/complete", response_model=CompleteSessionResponse)
def complete_session(
    session_id: str,
    payload: CompleteSessionRequest,
    user_id: str = Depends(get_current_user),
) -> dict[str, Any]:
    """Finalize an active workout session, computing total volume and PR count."""
    session_check = (
        supabase.table("workout_sessions")
        .select("id")
        .eq("id", session_id)
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    if not session_check.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Workout session not found",
        )

    sets_res = (
        supabase.table("workout_sets")
        .select("weight_kg, reps, is_pr")
        .eq("session_id", session_id)
        .eq("user_id", user_id)
        .execute()
    )
    sets = sets_res.data or []
    total_volume_kg = calculate_session_volume(sets)
    prs_hit = count_session_prs(sets)
    total_sets = len(sets)

    update_fields = {
        "completed": True,
        "duration_min": payload.duration_min,
        "total_volume_kg": total_volume_kg,
        "notes": payload.notes.strip() if payload.notes and payload.notes.strip() else None,
    }
    updated = (
        supabase.table("workout_sessions")
        .update(update_fields)
        .eq("id", session_id)
        .eq("user_id", user_id)
        .execute()
    )
    if not updated.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to complete workout session",
        )

    return {
        "session": updated.data[0],
        "total_sets": total_sets,
        "prs_hit": prs_hit,
    }


@router.get("/history", response_model=list[WorkoutHistoryItemResponse])
def list_history(user_id: str = Depends(get_current_user)) -> list[dict[str, Any]]:
    """Return the last 10 completed workout sessions with set and PR counts."""
    sessions_res = (
        supabase.table("workout_sessions")
        .select("*")
        .eq("user_id", user_id)
        .eq("completed", True)
        .order("session_date", desc=True)
        .order("created_at", desc=True)
        .limit(10)
        .execute()
    )
    sessions = sessions_res.data or []
    if not sessions:
        return []

    session_ids = [s["id"] for s in sessions]
    sets_res = (
        supabase.table("workout_sets")
        .select("session_id, is_pr")
        .eq("user_id", user_id)
        .in_("session_id", session_ids)
        .execute()
    )

    counts: dict[str, dict[str, int]] = {
        sid: {"total_sets": 0, "prs_hit": 0} for sid in session_ids
    }
    for row in sets_res.data or []:
        sid = row["session_id"]
        if sid in counts:
            counts[sid]["total_sets"] += 1
            if row.get("is_pr"):
                counts[sid]["prs_hit"] += 1

    return [
        {
            **session,
            "total_sets": counts[session["id"]]["total_sets"],
            "prs_hit": counts[session["id"]]["prs_hit"],
        }
        for session in sessions
    ]
