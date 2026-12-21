from datetime import date, timedelta
from typing import Any

from app.services.math_engine import (
    MIN_DAILY_CARBS_G,
    MIN_DAILY_KCAL,
    calculate_rolling_weight_series,
    evaluate_weekly_calorie_adjustment,
)


def _to_date(value: date | str) -> date:
    if isinstance(value, date):
        return value
    return date.fromisoformat(str(value)[:10])


def compute_weekly_metrics(
    goal: str,
    target_protein_g: int,
    workouts_planned: int,
    weighins: list[dict[str, Any]],
    meal_logs: list[dict[str, Any]],
    sessions: list[dict[str, Any]],
    reference_date: date | None = None,
) -> dict[str, Any]:
    """Deterministically compute 7-day check-in metrics and recommended calorie delta."""
    ref = reference_date or date.today()
    week_start_date = ref - timedelta(days=ref.weekday())

    curr_start = ref - timedelta(days=6)
    prev_end = ref - timedelta(days=7)
    prev_start = ref - timedelta(days=13)

    curr_weights: list[float] = []
    prev_weights: list[float] = []
    for entry in weighins:
        w_date = _to_date(entry["weigh_date"])
        weight = float(entry["weight_kg"])
        if curr_start <= w_date <= ref:
            curr_weights.append(weight)
        elif prev_start <= w_date <= prev_end:
            prev_weights.append(weight)

    avg_weight_kg = (
        round(sum(curr_weights) / len(curr_weights), 2) if curr_weights else None
    )
    prev_avg_weight_kg = (
        round(sum(prev_weights) / len(prev_weights), 2) if prev_weights else None
    )

    workouts_completed = 0
    for session in sessions:
        if not bool(session.get("completed")):
            continue
        s_date = _to_date(session["session_date"])
        if curr_start <= s_date <= ref:
            workouts_completed += 1

    protein_by_date: dict[date, float] = {}
    for meal in meal_logs:
        m_date = _to_date(meal["logged_date"])
        if curr_start <= m_date <= ref:
            protein_by_date[m_date] = protein_by_date.get(m_date, 0.0) + float(
                meal.get("protein_g") or 0.0
            )

    logged_days_count = len(protein_by_date)
    if target_protein_g > 0:
        daily_scores = [
            min(
                100.0,
                (protein_by_date.get(curr_start + timedelta(days=offset), 0.0) / target_protein_g)
                * 100.0,
            )
            for offset in range(7)
        ]
        protein_adherence_pct = round(sum(daily_scores) / 7.0, 1)
    else:
        protein_adherence_pct = 0.0

    if avg_weight_kg is not None and prev_avg_weight_kg is not None:
        adjustment = evaluate_weekly_calorie_adjustment(
            goal=goal,
            current_avg_kg=avg_weight_kg,
            prev_avg_kg=prev_avg_weight_kg,
            adherence_pct=protein_adherence_pct,
        )
        recommended_kcal_delta = int(adjustment["delta"])
        adjustment_reason = str(adjustment["reason"])
    else:
        recommended_kcal_delta = 0
        adjustment_reason = (
            "Need weigh-ins across two consecutive weeks before auto-adjusting calories."
        )

    return {
        "week_start_date": week_start_date,
        "avg_weight_kg": avg_weight_kg,
        "prev_avg_weight_kg": prev_avg_weight_kg,
        "workouts_completed": workouts_completed,
        "workouts_planned": max(0, int(workouts_planned or 0)),
        "protein_adherence_pct": protein_adherence_pct,
        "logged_days_count": logged_days_count,
        "recommended_kcal_delta": recommended_kcal_delta,
        "adjustment_reason": adjustment_reason,
    }


def apply_calorie_delta_to_targets(
    target_kcal: int,
    target_protein_g: int,
    target_fat_g: int,
    delta: int,
) -> dict[str, int]:
    """Apply a weekly calorie adjustment while locking protein/fat and recomputing carbs."""
    new_target_kcal = max(MIN_DAILY_KCAL, int(target_kcal) + int(delta))
    locked_protein = int(target_protein_g)
    locked_fat = int(target_fat_g)
    new_target_carbs_g = max(
        MIN_DAILY_CARBS_G,
        round((new_target_kcal - (locked_protein * 4) - (locked_fat * 9)) / 4),
    )
    return {
        "target_kcal": new_target_kcal,
        "target_protein_g": locked_protein,
        "target_carbs_g": new_target_carbs_g,
        "target_fat_g": locked_fat,
    }


def build_coach_context_snapshot(
    profile: dict[str, Any] | None,
    templates: list[dict[str, Any]],
    sessions: list[dict[str, Any]],
    recent_sets: list[dict[str, Any]],
    meal_logs: list[dict[str, Any]],
    weighins: list[dict[str, Any]],
    latest_checkin: dict[str, Any] | None,
    daily_activity: list[dict[str, Any]] | None = None,
    reference_date: date | None = None,
) -> dict[str, Any]:
    """Assemble a compact, token-efficient 14-day JSON context snapshot for Gemini coaching."""
    p = profile or {}
    profile_summary = {
        "full_name": p.get("full_name"),
        "weight_kg": float(p["weight_kg"]) if p.get("weight_kg") is not None else None,
        "height_cm": float(p["height_cm"]) if p.get("height_cm") is not None else None,
        "age": p.get("age"),
        "sex": p.get("sex"),
        "activity_level": p.get("activity_level"),
        "goal": p.get("goal", "recomp"),
        "gym_days_per_week": p.get("gym_days_per_week"),
        "target_kcal": p.get("target_kcal"),
        "target_protein_g": p.get("target_protein_g"),
        "target_carbs_g": p.get("target_carbs_g"),
        "target_fat_g": p.get("target_fat_g"),
    }

    active_split = [
        {
            "day_name": tpl.get("day_name"),
            "exercises": [
                ex.get("name")
                for ex in (tpl.get("exercises") or [])
                if isinstance(ex, dict) and ex.get("name")
            ],
        }
        for tpl in templates
    ]

    sets_by_session: dict[str, list[dict[str, Any]]] = {}
    for row in recent_sets:
        sid = str(row.get("session_id") or "")
        if sid:
            sets_by_session.setdefault(sid, []).append(row)

    recent_workouts: list[dict[str, Any]] = []
    for session in sessions:
        if not bool(session.get("completed")):
            continue
        sid = str(session.get("id") or "")
        s_sets = sets_by_session.get(sid, [])

        # Top set per exercise (by weight_kg then reps)
        top_by_ex: dict[str, dict[str, Any]] = {}
        prs: list[str] = []
        for s in s_sets:
            ex_name = str(s.get("exercise_name") or "").strip()
            if not ex_name:
                continue
            w = float(s.get("weight_kg") or 0.0)
            r = int(s.get("reps") or 0)
            est = float(s["est_1rm"]) if s.get("est_1rm") is not None else None
            if bool(s.get("is_pr")):
                prs.append(f"{ex_name} ({w}kg x {r})")
            prev = top_by_ex.get(ex_name)
            if prev is None or (w, r) > (prev["weight_kg"], prev["reps"]):
                top_by_ex[ex_name] = {
                    "exercise": ex_name,
                    "weight_kg": w,
                    "reps": r,
                    "est_1rm": est,
                }

        recent_workouts.append(
            {
                "date": str(session.get("session_date")),
                "day_name": session.get("day_name"),
                "duration_min": session.get("duration_min"),
                "total_volume_kg": round(float(session.get("total_volume_kg") or 0.0), 2),
                "top_lifts": list(top_by_ex.values())[:6],
                "prs": prs,
            }
        )

    daily_meals_map: dict[str, dict[str, Any]] = {}
    for meal in meal_logs:
        m_date = str(meal.get("logged_date"))[:10]
        day_entry = daily_meals_map.setdefault(
            m_date,
            {
                "date": m_date,
                "kcal": 0,
                "protein_g": 0.0,
                "carbs_g": 0.0,
                "fat_g": 0.0,
                "meal_count": 0,
            },
        )
        day_entry["kcal"] += int(meal.get("kcal") or 0)
        day_entry["protein_g"] = round(
            day_entry["protein_g"] + float(meal.get("protein_g") or 0.0), 1
        )
        day_entry["carbs_g"] = round(
            day_entry["carbs_g"] + float(meal.get("carbs_g") or 0.0), 1
        )
        day_entry["fat_g"] = round(
            day_entry["fat_g"] + float(meal.get("fat_g") or 0.0), 1
        )
        day_entry["meal_count"] += 1

    daily_nutrition_14d = [
        daily_meals_map[d] for d in sorted(daily_meals_map.keys())
    ]

    weight_series = calculate_rolling_weight_series(weighins, window_days=7)
    weight_trend = {
        "latest_weight_kg": weight_series["latest_weight_kg"],
        "current_7d_avg_kg": weight_series["current_7d_avg_kg"],
        "prev_7d_avg_kg": weight_series["prev_7d_avg_kg"],
        "weekly_delta_kg": weight_series["weekly_delta_kg"],
        "logged_count": len(weight_series["points"]),
    }

    checkin_summary: dict[str, Any] | None = None
    if latest_checkin:
        checkin_summary = {
            "week_start_date": str(latest_checkin.get("week_start_date")),
            "avg_weight_kg": (
                float(latest_checkin["avg_weight_kg"])
                if latest_checkin.get("avg_weight_kg") is not None
                else None
            ),
            "prev_avg_weight_kg": (
                float(latest_checkin["prev_avg_weight_kg"])
                if latest_checkin.get("prev_avg_weight_kg") is not None
                else None
            ),
            "workouts_completed": latest_checkin.get("workouts_completed"),
            "workouts_planned": latest_checkin.get("workouts_planned"),
            "protein_adherence_pct": (
                float(latest_checkin["protein_adherence_pct"])
                if latest_checkin.get("protein_adherence_pct") is not None
                else None
            ),
            "recommended_kcal_delta": latest_checkin.get("recommended_kcal_delta"),
            "applied": bool(latest_checkin.get("applied")),
        }

    snapshot: dict[str, Any] = {
        "profile": profile_summary,
        "active_split": active_split,
        "recent_workouts": recent_workouts[:10],
        "daily_nutrition_14d": daily_nutrition_14d,
        "weight_trend": weight_trend,
        "latest_checkin": checkin_summary,
    }

    if daily_activity is not None:
        sorted_activity = sorted(
            daily_activity,
            key=lambda row: str(row.get("activity_date") or ""),
        )
        ref_date = reference_date or date.today()
        today_iso = ref_date.isoformat()
        cutoff_7d_iso = (ref_date - timedelta(days=6)).isoformat()

        today_row = next(
            (
                row
                for row in sorted_activity
                if str(row.get("activity_date") or "")[:10] == today_iso
            ),
            None,
        )
        today_steps = int(today_row.get("steps") or 0) if today_row else 0

        recent_7d_steps = [
            int(row.get("steps") or 0)
            for row in sorted_activity
            if str(row.get("activity_date") or "")[:10] >= cutoff_7d_iso
        ]
        avg_7d_steps = (
            round(sum(recent_7d_steps) / len(recent_7d_steps))
            if recent_7d_steps
            else 0
        )

        snapshot["activity_14d"] = {
            "today_steps": today_steps,
            "avg_7d_steps": avg_7d_steps,
            "daily_step_goal": int(p.get("daily_step_goal") or 8000),
            "recent_days": [
                {
                    "date": str(row.get("activity_date") or "")[:10],
                    "steps": int(row.get("steps") or 0),
                    "distance_km": round(float(row.get("distance_km") or 0.0), 2),
                    "active_kcal": int(row.get("active_kcal") or 0),
                    "source": row.get("source"),
                }
                for row in sorted_activity[-14:]
            ],
        }

    return snapshot
