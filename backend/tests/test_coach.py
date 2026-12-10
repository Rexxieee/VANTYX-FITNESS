from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.main import app
from app.services.checkin_engine import (
    apply_calorie_delta_to_targets,
    build_coach_context_snapshot,
    compute_weekly_metrics,
)


def _make_daily_meals(
    ref_date: date,
    days_logged: int,
    protein_per_day: float,
) -> list[dict]:
    start = ref_date - timedelta(days=6)
    return [
        {
            "logged_date": (start + timedelta(days=i)).isoformat(),
            "meal_name": "Daily Meals",
            "kcal": 2400,
            "protein_g": protein_per_day,
            "carbs_g": 260.0,
            "fat_g": 65.0,
        }
        for i in range(days_logged)
    ]


class TestComputeWeeklyMetrics:
    def test_lean_bulk_stall_recommends_plus_150_kcal(self) -> None:
        ref = date(2026, 12, 10)
        # Current 7d: [Dec 4..Dec 10] avg = 80.10 | Prev 7d: [Nov 27..Dec 3] avg = 80.00 -> diff = +0.10 (< 0.15)
        weighins = [
            {"id": "1", "weigh_date": "2026-11-28", "weight_kg": 80.0},
            {"id": "2", "weigh_date": "2026-12-01", "weight_kg": 80.0},
            {"id": "3", "weigh_date": "2026-12-06", "weight_kg": 80.1},
            {"id": "4", "weigh_date": "2026-12-10", "weight_kg": 80.1},
        ]
        # 6 of 7 days hitting 100% protein -> 600/7 = 85.7% (>= 80%)
        meals = _make_daily_meals(ref, days_logged=6, protein_per_day=160.0)
        sessions = [
            {"id": "s1", "session_date": "2026-12-05", "completed": True},
            {"id": "s2", "session_date": "2026-12-07", "completed": True},
            {"id": "s3", "session_date": "2026-12-09", "completed": True},
            {"id": "s4", "session_date": "2026-12-10", "completed": False},
        ]

        result = compute_weekly_metrics(
            goal="lean_bulk",
            target_protein_g=160,
            workouts_planned=4,
            weighins=weighins,
            meal_logs=meals,
            sessions=sessions,
            reference_date=ref,
        )

        assert result["week_start_date"] == date(2026, 12, 7)  # Monday
        assert result["avg_weight_kg"] == 80.1
        assert result["prev_avg_weight_kg"] == 80.0
        assert result["workouts_completed"] == 3
        assert result["workouts_planned"] == 4
        assert result["logged_days_count"] == 6
        assert result["protein_adherence_pct"] == 85.7
        assert result["recommended_kcal_delta"] == 150

    def test_cut_stall_recommends_minus_150_kcal(self) -> None:
        ref = date(2026, 12, 10)
        # Current avg = 79.90, Prev avg = 80.00 -> diff = -0.10 (> -0.25 stall)
        weighins = [
            {"id": "1", "weigh_date": "2026-11-30", "weight_kg": 80.0},
            {"id": "2", "weigh_date": "2026-12-08", "weight_kg": 79.9},
        ]
        # Over-hitting protein on logged days caps each day at 100%
        meals = _make_daily_meals(ref, days_logged=7, protein_per_day=200.0)

        result = compute_weekly_metrics(
            goal="cut",
            target_protein_g=160,
            workouts_planned=4,
            weighins=weighins,
            meal_logs=meals,
            sessions=[],
            reference_date=ref,
        )

        assert result["protein_adherence_pct"] == 100.0
        assert result["recommended_kcal_delta"] == -150

    def test_low_adherence_holds_calories_despite_stall(self) -> None:
        ref = date(2026, 12, 10)
        weighins = [
            {"id": "1", "weigh_date": "2026-11-30", "weight_kg": 80.0},
            {"id": "2", "weigh_date": "2026-12-08", "weight_kg": 80.0},
        ]
        # Only 4 of 7 days logged -> 57.1% (< 80%)
        meals = _make_daily_meals(ref, days_logged=4, protein_per_day=160.0)

        result = compute_weekly_metrics(
            goal="lean_bulk",
            target_protein_g=160,
            workouts_planned=4,
            weighins=weighins,
            meal_logs=meals,
            sessions=[],
            reference_date=ref,
        )

        assert result["protein_adherence_pct"] == 57.1
        assert result["recommended_kcal_delta"] == 0
        assert "below 80%" in result["adjustment_reason"]

    def test_insufficient_weighins_holds_calories(self) -> None:
        ref = date(2026, 12, 10)
        # Only current week has weigh-ins, no previous week baseline
        weighins = [
            {"id": "1", "weigh_date": "2026-12-08", "weight_kg": 80.0},
            {"id": "2", "weigh_date": "2026-12-10", "weight_kg": 80.2},
        ]
        meals = _make_daily_meals(ref, days_logged=7, protein_per_day=160.0)

        result = compute_weekly_metrics(
            goal="lean_bulk",
            target_protein_g=160,
            workouts_planned=4,
            weighins=weighins,
            meal_logs=meals,
            sessions=[],
            reference_date=ref,
        )

        assert result["avg_weight_kg"] == 80.1
        assert result["prev_avg_weight_kg"] is None
        assert result["recommended_kcal_delta"] == 0
        assert (
            result["adjustment_reason"]
            == "Need weigh-ins across two consecutive weeks before auto-adjusting calories."
        )


class TestApplyCalorieDeltaToTargets:
    def test_locks_protein_and_fat_and_recomputes_carbs(self) -> None:
        # 2400 + 150 = 2550 kcal | P=160 (640), F=64 (576) -> remaining 1334 / 4 = 333.5 -> 334g
        updated = apply_calorie_delta_to_targets(
            target_kcal=2400,
            target_protein_g=160,
            target_fat_g=64,
            delta=150,
        )
        assert updated == {
            "target_kcal": 2550,
            "target_protein_g": 160,
            "target_carbs_g": 334,
            "target_fat_g": 64,
        }

    def test_respects_1500_kcal_floor_and_50g_carb_floor(self) -> None:
        updated = apply_calorie_delta_to_targets(
            target_kcal=1550,
            target_protein_g=200,
            target_fat_g=80,
            delta=-150,
        )
        assert updated["target_kcal"] == 1500
        assert updated["target_protein_g"] == 200
        assert updated["target_fat_g"] == 80
        assert updated["target_carbs_g"] == 50


class TestCoachContextSnapshot:
    def test_snapshot_contains_expected_compact_sections(self) -> None:
        snapshot = build_coach_context_snapshot(
            profile={
                "full_name": "Rex",
                "weight_kg": 80.0,
                "goal": "lean_bulk",
                "target_kcal": 3000,
                "target_protein_g": 160,
            },
            templates=[
                {
                    "day_name": "Upper Body A",
                    "exercises": [{"name": "Barbell Bench Press"}],
                }
            ],
            sessions=[
                {
                    "id": "sess-1",
                    "session_date": "2026-12-09",
                    "day_name": "Upper Body A",
                    "duration_min": 55,
                    "total_volume_kg": 4200.0,
                    "completed": True,
                }
            ],
            recent_sets=[
                {
                    "session_id": "sess-1",
                    "exercise_name": "Barbell Bench Press",
                    "weight_kg": 85.0,
                    "reps": 8,
                    "est_1rm": 107.67,
                    "is_pr": True,
                }
            ],
            meal_logs=[
                {
                    "logged_date": "2026-12-09",
                    "kcal": 830,
                    "protein_g": 35.0,
                    "carbs_g": 96.0,
                    "fat_g": 31.0,
                }
            ],
            weighins=[
                {"id": "w1", "weigh_date": "2026-12-09", "weight_kg": 80.4}
            ],
            latest_checkin=None,
        )

        assert set(snapshot.keys()) == {
            "profile",
            "active_split",
            "recent_workouts",
            "daily_nutrition_14d",
            "weight_trend",
            "latest_checkin",
        }
        assert snapshot["profile"]["goal"] == "lean_bulk"
        assert snapshot["active_split"][0]["day_name"] == "Upper Body A"
        assert len(snapshot["recent_workouts"]) == 1
        assert snapshot["recent_workouts"][0]["prs"] == ["Barbell Bench Press (85.0kg x 8)"]
        assert snapshot["daily_nutrition_14d"][0]["kcal"] == 830
        assert snapshot["weight_trend"]["latest_weight_kg"] == 80.4


class TestCoachEndpointsAuth:
    def test_unauthenticated_coach_routes_return_401(self) -> None:
        client = TestClient(app)
        assert client.get("/api/coach/messages").status_code == 401
        assert (
            client.post("/api/coach/chat", json={"message": "Hi coach"}).status_code
            == 401
        )
        assert client.get("/api/coach/checkins").status_code == 401
        assert client.post("/api/coach/checkins/generate").status_code == 401
        assert client.delete("/api/coach/messages").status_code == 401
        assert (
            client.post("/api/coach/checkins/some-checkin-id/apply").status_code == 401
        )
