from datetime import date, timedelta
from typing import Any

ACTIVITY_MULTIPLIERS: dict[str, float] = {
    "sedentary": 1.2,
    "light": 1.375,
    "moderate": 1.55,
    "active": 1.725,
    "very_active": 1.9,
}

GOAL_CALORIE_ADJUSTMENTS: dict[str, int] = {
    "cut": -400,
    "lean_bulk": 250,
    "recomp": 0,
}

MIN_DAILY_KCAL = 1500
MIN_DAILY_CARBS_G = 50
MAX_CLEAN_RPE = 8.5


def calculate_macros(
    weight_kg: float,
    height_cm: float,
    age: int,
    sex: str,
    activity_level: str,
    goal: str,
) -> dict[str, int]:
    """Compute Mifflin-St Jeor BMR, TDEE, and daily macro targets deterministically."""
    if weight_kg <= 0:
        raise ValueError("weight_kg must be greater than 0")
    if height_cm <= 0:
        raise ValueError("height_cm must be greater than 0")
    if age <= 0 or age >= 130:
        raise ValueError("age must be between 1 and 129")
    if sex not in ("male", "female"):
        raise ValueError(f"Unsupported sex: {sex!r}")
    if activity_level not in ACTIVITY_MULTIPLIERS:
        raise ValueError(f"Unsupported activity_level: {activity_level!r}")
    if goal not in GOAL_CALORIE_ADJUSTMENTS:
        raise ValueError(f"Unsupported goal: {goal!r}")

    sex_offset = 5 if sex == "male" else -161
    bmr_raw = (10 * weight_kg) + (6.25 * height_cm) - (5 * age) + sex_offset
    tdee_raw = bmr_raw * ACTIVITY_MULTIPLIERS[activity_level]

    bmr = round(bmr_raw)
    tdee = round(tdee_raw)
    target_kcal = max(MIN_DAILY_KCAL, round(tdee_raw + GOAL_CALORIE_ADJUSTMENTS[goal]))

    target_protein_g = round(weight_kg * 2.0)
    target_fat_g = round(weight_kg * 0.8)
    target_carbs_g = max(
        MIN_DAILY_CARBS_G,
        round((target_kcal - (target_protein_g * 4) - (target_fat_g * 9)) / 4),
    )

    return {
        "bmr": bmr,
        "tdee": tdee,
        "target_kcal": target_kcal,
        "target_protein_g": target_protein_g,
        "target_carbs_g": target_carbs_g,
        "target_fat_g": target_fat_g,
    }


def calculate_epley_1rm(weight_kg: float, reps: int) -> float:
    """Estimate 1RM using the Epley formula."""
    if reps <= 1:
        return float(round(weight_kg, 2))
    return float(round(weight_kg * (1 + reps / 30), 2))


def calculate_next_target(
    last_sets: list[dict[str, Any]],
    target_sets: int,
    min_reps: int,
    max_reps: int,
    is_lower_body: bool,
) -> dict[str, Any]:
    """Compute next session weight/rep target using double-progression overload rules."""
    if not last_sets:
        return {
            "status": "calibrate",
            "target_weight_kg": None,
            "target_reps": min_reps,
            "guidance": "Start conservative to log your baseline.",
        }

    working_weight = round(max(float(s["weight_kg"]) for s in last_sets), 2)
    met_set_count = len(last_sets) >= target_sets
    all_hit_top_reps = all(int(s["reps"]) >= max_reps for s in last_sets)
    all_clean_rpe = all(
        s.get("rpe") is None or float(s["rpe"]) <= MAX_CLEAN_RPE
        for s in last_sets
    )

    if met_set_count and all_hit_top_reps and all_clean_rpe:
        increment = 5.0 if is_lower_body else 2.5
        next_weight = round(working_weight + increment, 2)
        return {
            "status": "increase_weight",
            "target_weight_kg": next_weight,
            "target_reps": min_reps,
            "guidance": (
                f"Hit all sets at top reps — add +{increment}kg and build back up "
                f"from {min_reps} reps."
            ),
        }

    best_reps = max(int(s["reps"]) for s in last_sets)
    next_reps = min(max_reps, best_reps + 1)
    return {
        "status": "increase_reps",
        "target_weight_kg": working_weight,
        "target_reps": next_reps,
        "guidance": f"Hold {working_weight}kg and push for {next_reps} reps across all sets.",
    }


def evaluate_weekly_calorie_adjustment(
    goal: str,
    current_avg_kg: float,
    prev_avg_kg: float,
    adherence_pct: float,
) -> dict[str, Any]:
    """Recommend weekly calorie delta based on rolling weight trend and adherence."""
    if goal not in GOAL_CALORIE_ADJUSTMENTS:
        raise ValueError(f"Unsupported goal: {goal!r}")

    if adherence_pct < 80:
        return {
            "delta": 0,
            "reason": "Adherence below 80% — hold calories steady and lock in consistency first.",
        }

    weight_diff = round(current_avg_kg - prev_avg_kg, 2)

    if goal == "lean_bulk" and weight_diff < 0.15:
        return {
            "delta": 150,
            "reason": "Weight gain stalled under 0.15kg/week — bump +150 kcal.",
        }
    if goal == "lean_bulk" and weight_diff > 0.5:
        return {
            "delta": -100,
            "reason": "Gaining faster than 0.5kg/week — trim 100 kcal to keep gains lean.",
        }
    if goal == "cut" and weight_diff > -0.25:
        return {
            "delta": -150,
            "reason": "Fat loss slowed under 0.25kg/week — drop 150 kcal.",
        }
    if goal == "cut" and weight_diff < -0.9:
        return {
            "delta": 150,
            "reason": "Losing faster than 0.9kg/week — add +150 kcal to protect muscle.",
        }

    return {
        "delta": 0,
        "reason": "Progress is right on target — keep calories unchanged.",
    }


def _parse_iso_date(value: date | str) -> date:
    if isinstance(value, date):
        return value
    return date.fromisoformat(str(value)[:10])


def calculate_rolling_weight_series(
    weighins: list[dict[str, Any]],
    window_days: int = 7,
) -> dict[str, Any]:
    """Compute calendar-window 7-day rolling bodyweight series and weekly summary stats."""
    if window_days < 1:
        raise ValueError("window_days must be at least 1")

    if not weighins:
        return {
            "points": [],
            "latest_weight_kg": None,
            "current_7d_avg_kg": None,
            "prev_7d_avg_kg": None,
            "weekly_delta_kg": None,
        }

    normalized: list[tuple[date, dict[str, Any]]] = sorted(
        ((_parse_iso_date(entry["weigh_date"]), entry) for entry in weighins),
        key=lambda pair: pair[0],
    )

    points: list[dict[str, Any]] = []
    for entry_date, entry in normalized:
        window_start = entry_date - timedelta(days=window_days - 1)
        window_weights = [
            float(other["weight_kg"])
            for other_date, other in normalized
            if window_start <= other_date <= entry_date
        ]
        rolling_avg = round(sum(window_weights) / len(window_weights), 2)
        points.append(
            {
                "id": str(entry["id"]),
                "weigh_date": entry_date.isoformat(),
                "weight_kg": round(float(entry["weight_kg"]), 2),
                "rolling_avg_7d": rolling_avg,
            }
        )

    latest_date, latest_entry = normalized[-1]
    latest_weight_kg = round(float(latest_entry["weight_kg"]), 2)

    curr_start = latest_date - timedelta(days=window_days - 1)
    curr_weights = [
        float(entry["weight_kg"])
        for entry_date, entry in normalized
        if curr_start <= entry_date <= latest_date
    ]
    current_7d_avg_kg = (
        round(sum(curr_weights) / len(curr_weights), 2) if curr_weights else None
    )

    prev_end = curr_start - timedelta(days=1)
    prev_start = prev_end - timedelta(days=window_days - 1)
    prev_weights = [
        float(entry["weight_kg"])
        for entry_date, entry in normalized
        if prev_start <= entry_date <= prev_end
    ]
    prev_7d_avg_kg = (
        round(sum(prev_weights) / len(prev_weights), 2) if prev_weights else None
    )

    weekly_delta_kg = (
        round(current_7d_avg_kg - prev_7d_avg_kg, 2)
        if current_7d_avg_kg is not None and prev_7d_avg_kg is not None
        else None
    )

    return {
        "points": points,
        "latest_weight_kg": latest_weight_kg,
        "current_7d_avg_kg": current_7d_avg_kg,
        "prev_7d_avg_kg": prev_7d_avg_kg,
        "weekly_delta_kg": weekly_delta_kg,
    }


def aggregate_strength_progression(sets: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Aggregate workout sets into per-exercise e1RM history curves and all-time PRs."""
    if not sets:
        return []

    grouped: dict[str, dict[str, Any]] = {}

    for row in sets:
        raw_name = str(row.get("exercise_name") or "").strip()
        if not raw_name:
            continue
        key = raw_name.lower()
        session_date = _parse_iso_date(row["session_date"]).isoformat()
        weight_kg = float(row.get("weight_kg") or 0.0)
        reps = int(row.get("reps") or 0)
        est_1rm_raw = row.get("est_1rm")
        est_1rm = (
            float(est_1rm_raw)
            if est_1rm_raw is not None
            else calculate_epley_1rm(weight_kg, reps)
        )
        is_pr = bool(row.get("is_pr"))

        bucket = grouped.setdefault(
            key,
            {
                "exercise_name": raw_name,
                "sets": [],
                "by_date": {},
            },
        )
        set_item = {
            "session_date": session_date,
            "weight_kg": weight_kg,
            "reps": reps,
            "est_1rm": est_1rm,
            "is_pr": is_pr,
        }
        bucket["sets"].append(set_item)
        bucket["by_date"].setdefault(session_date, []).append(set_item)

    results: list[dict[str, Any]] = []
    for bucket in grouped.values():
        ex_sets: list[dict[str, Any]] = bucket["sets"]
        by_date: dict[str, list[dict[str, Any]]] = bucket["by_date"]

        history: list[dict[str, Any]] = []
        for s_date in sorted(by_date.keys()):
            day_sets = by_date[s_date]
            history.append(
                {
                    "session_date": s_date,
                    "peak_1rm": round(max(s["est_1rm"] for s in day_sets), 2),
                    "top_weight_kg": round(max(s["weight_kg"] for s in day_sets), 2),
                    "session_volume_kg": round(
                        sum(s["weight_kg"] * s["reps"] for s in day_sets), 2
                    ),
                }
            )

        best_set = max(
            ex_sets,
            key=lambda s: (s["est_1rm"], s["weight_kg"], s["reps"]),
        )
        results.append(
            {
                "exercise_name": bucket["exercise_name"],
                "best_1rm": round(best_set["est_1rm"], 2),
                "best_set_weight_kg": round(best_set["weight_kg"], 2),
                "best_set_reps": int(best_set["reps"]),
                "total_sets": len(ex_sets),
                "session_count": len(history),
                "history": history,
            }
        )

    results.sort(
        key=lambda item: (
            -item["session_count"],
            -item["best_1rm"],
            item["exercise_name"].lower(),
        )
    )
    return results


def estimate_activity_metrics(
    steps: int,
    weight_kg: float = 70.0,
    height_cm: float = 175.0,
    distance_km: float | None = None,
    active_kcal: int | None = None,
) -> dict[str, int | float]:
    """Deterministically estimate distance (km) and active calories from steps and biometrics."""
    safe_steps = max(0, int(steps))
    safe_weight = float(weight_kg) if weight_kg and weight_kg > 0 else 70.0
    safe_height = float(height_cm) if height_cm and height_cm > 0 else 175.0

    stride_km = (safe_height * 0.415) / 100000.0
    resolved_distance = (
        round(max(0.0, float(distance_km)), 2)
        if distance_km is not None
        else round(safe_steps * stride_km, 2)
    )
    resolved_kcal = (
        max(0, int(round(active_kcal)))
        if active_kcal is not None
        else max(0, int(round(safe_steps * 0.04 * (safe_weight / 70.0))))
    )
    return {
        "steps": safe_steps,
        "distance_km": resolved_distance,
        "active_kcal": resolved_kcal,
    }
