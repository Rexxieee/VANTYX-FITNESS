from datetime import date, datetime, timedelta
from typing import Any

LATE_DAY_PROTEIN_CHECK_HOUR = 16
LATE_DAY_PROTEIN_RATIO = 0.75
WEEKLY_CHECKIN_WEEKDAY = 6  # Sunday (Monday=0 .. Sunday=6)


def evaluate_reminder_status(
    *,
    sessions: list[dict[str, Any]],
    weighins: list[dict[str, Any]],
    meal_logs: list[dict[str, Any]],
    weekly_checkins: list[dict[str, Any]],
    profile: dict[str, Any] | None = None,
    target_date: date | None = None,
    local_hour: int | None = None,
) -> dict[str, Any]:
    """Evaluate today's/week's actions and return pending 'haven't started yet' reminders."""
    resolved_date = target_date or date.today()
    resolved_date_iso = resolved_date.isoformat()
    resolved_hour = (
        datetime.now().hour
        if local_hour is None
        else max(0, min(23, int(local_hour)))
    )
    week_start_iso = (
        resolved_date - timedelta(days=resolved_date.weekday())
    ).isoformat()

    gym_started = any(
        str(session.get("session_date") or "")[:10] == resolved_date_iso
        for session in sessions
    )

    weigh_in_logged = any(
        str(entry.get("weigh_date") or "")[:10] == resolved_date_iso
        for entry in weighins
    )

    today_meals = [
        meal
        for meal in meal_logs
        if str(meal.get("logged_date") or "")[:10] == resolved_date_iso
    ]
    meals_logged_count = len(today_meals)
    protein_logged_g = round(
        sum(float(meal.get("protein_g") or 0.0) for meal in today_meals),
        1,
    )
    protein_target_g = int((profile or {}).get("target_protein_g") or 0)

    if protein_target_g > 0 and protein_logged_g >= protein_target_g:
        protein_on_track = True
    elif meals_logged_count == 0:
        protein_on_track = False
    elif (
        protein_target_g > 0
        and resolved_hour >= LATE_DAY_PROTEIN_CHECK_HOUR
        and protein_logged_g < (protein_target_g * LATE_DAY_PROTEIN_RATIO)
    ):
        protein_on_track = False
    else:
        protein_on_track = True

    weekly_checkin_done = any(
        str(row.get("week_start_date") or "")[:10] == week_start_iso
        for row in weekly_checkins
    )
    weekly_checkin_due = (
        resolved_date.weekday() == WEEKLY_CHECKIN_WEEKDAY and not weekly_checkin_done
    )

    pending_items: list[dict[str, str]] = []

    if not gym_started:
        pending_items.append(
            {
                "key": "gym",
                "title": "Gym session not started yet",
                "description": "Open Workout Mode to kick off today's training session.",
                "route": "/workout",
                "cta_label": "Start Workout",
            }
        )

    if not weigh_in_logged:
        pending_items.append(
            {
                "key": "weigh_in",
                "title": "Morning weigh-in not logged",
                "description": "Step on the scale and log today's weight to keep your 7-day trend sharp.",
                "route": "/",
                "cta_label": "Log Weigh-In",
            }
        )

    if not protein_on_track:
        if meals_logged_count == 0:
            protein_desc = (
                f"No meals logged yet today (target {protein_target_g}g protein)."
                if protein_target_g > 0
                else "No meals or protein logged yet today."
            )
        else:
            protein_desc = (
                f"{protein_logged_g:g}g / {protein_target_g}g protein logged so far — "
                "add a high-protein meal before tonight."
            )
        pending_items.append(
            {
                "key": "protein",
                "title": "Protein logging behind",
                "description": protein_desc,
                "route": "/diet",
                "cta_label": "Log Meal",
            }
        )

    if weekly_checkin_due:
        pending_items.append(
            {
                "key": "weekly_checkin",
                "title": "Weekly check-in pending",
                "description": "Sunday audit ready — review your 7-day weight trend and macro targets.",
                "route": "/coach",
                "cta_label": "Open Coach",
            }
        )

    return {
        "date": resolved_date,
        "gym_started": gym_started,
        "weigh_in_logged": weigh_in_logged,
        "protein_on_track": protein_on_track,
        "weekly_checkin_done": weekly_checkin_done,
        "weekly_checkin_due": weekly_checkin_due,
        "protein_logged_g": protein_logged_g,
        "protein_target_g": protein_target_g,
        "meals_logged_count": meals_logged_count,
        "pending_items": pending_items,
    }
