from fastapi.testclient import TestClient

from app.main import app
from app.services.math_engine import (
    aggregate_strength_progression,
    calculate_rolling_weight_series,
)


class TestRollingWeightSeries:
    def test_empty_weighins_returns_null_summary(self) -> None:
        result = calculate_rolling_weight_series([])
        assert result == {
            "points": [],
            "latest_weight_kg": None,
            "current_7d_avg_kg": None,
            "prev_7d_avg_kg": None,
            "weekly_delta_kg": None,
        }

    def test_calendar_window_with_missing_days_and_weekly_delta(self) -> None:
        # Unsorted input spanning two 7-day calendar windows with missing days
        # Latest date = 2026-12-10
        # Current 7d calendar window: [2026-12-04 .. 2026-12-10] -> weights: 81.0, 81.4, 81.8 -> avg = 81.4
        # Previous 7d calendar window: [2026-11-27 .. 2026-12-03] -> weights: 80.0, 80.4 -> avg = 80.2
        # Weekly delta = 81.4 - 80.2 = +1.2
        entries = [
            {"id": "w5", "weigh_date": "2026-12-10", "weight_kg": 81.8},
            {"id": "w2", "weigh_date": "2026-12-02", "weight_kg": 80.4},
            {"id": "w4", "weigh_date": "2026-12-07", "weight_kg": 81.4},
            {"id": "w1", "weigh_date": "2026-11-28", "weight_kg": 80.0},
            {"id": "w3", "weigh_date": "2026-12-05", "weight_kg": 81.0},
        ]

        result = calculate_rolling_weight_series(entries, window_days=7)

        assert [p["weigh_date"] for p in result["points"]] == [
            "2026-11-28",
            "2026-12-02",
            "2026-12-05",
            "2026-12-07",
            "2026-12-10",
        ]
        # 2026-11-28 window [11-22..11-28]: [80.0] -> 80.0
        assert result["points"][0]["rolling_avg_7d"] == 80.0
        # 2026-12-02 window [11-26..12-02]: [80.0, 80.4] -> 80.2
        assert result["points"][1]["rolling_avg_7d"] == 80.2
        # 2026-12-05 window [11-29..12-05]: [80.4, 81.0] (11-28 is 7 days prior, outside 6-day lookback) -> 80.7
        assert result["points"][2]["rolling_avg_7d"] == 80.7
        # 2026-12-07 window [12-01..12-07]: [80.4, 81.0, 81.4] -> 80.93
        assert result["points"][3]["rolling_avg_7d"] == 80.93
        # 2026-12-10 window [12-04..12-10]: [81.0, 81.4, 81.8] -> 81.4
        assert result["points"][4]["rolling_avg_7d"] == 81.4

        assert result["latest_weight_kg"] == 81.8
        assert result["current_7d_avg_kg"] == 81.4
        assert result["prev_7d_avg_kg"] == 80.2
        assert result["weekly_delta_kg"] == 1.2

    def test_single_week_has_no_previous_window_delta(self) -> None:
        entries = [
            {"id": "w1", "weigh_date": "2026-12-08", "weight_kg": 79.5},
            {"id": "w2", "weigh_date": "2026-12-10", "weight_kg": 79.9},
        ]
        result = calculate_rolling_weight_series(entries)
        assert result["latest_weight_kg"] == 79.9
        assert result["current_7d_avg_kg"] == 79.7
        assert result["prev_7d_avg_kg"] is None
        assert result["weekly_delta_kg"] is None


class TestStrengthProgressionAggregation:
    def test_groups_multi_session_sets_and_sorts_by_sessions_then_1rm(self) -> None:
        sets = [
            # Barbell Bench Press across 2 sessions (including case variation)
            {
                "exercise_name": "Barbell Bench Press",
                "session_date": "2026-12-01",
                "weight_kg": 80.0,
                "reps": 8,
                "est_1rm": 101.33,
                "is_pr": True,
            },
            {
                "exercise_name": "barbell bench press",
                "session_date": "2026-12-01",
                "weight_kg": 80.0,
                "reps": 6,
                "est_1rm": 96.0,
                "is_pr": False,
            },
            {
                "exercise_name": "Barbell Bench Press",
                "session_date": "2026-12-08",
                "weight_kg": 85.0,
                "reps": 8,
                "est_1rm": 107.67,
                "is_pr": True,
            },
            # Barbell Back Squat across 1 session (higher 1RM, fewer sessions)
            {
                "exercise_name": "Barbell Back Squat",
                "session_date": "2026-12-05",
                "weight_kg": 120.0,
                "reps": 5,
                "est_1rm": 140.0,
                "is_pr": True,
            },
            # EZ-Bar Curl across 1 session (lower 1RM)
            {
                "exercise_name": "EZ-Bar Curl",
                "session_date": "2026-12-05",
                "weight_kg": 35.0,
                "reps": 10,
                "est_1rm": 46.67,
                "is_pr": True,
            },
        ]

        result = aggregate_strength_progression(sets)
        assert [ex["exercise_name"] for ex in result] == [
            "Barbell Bench Press",
            "Barbell Back Squat",
            "EZ-Bar Curl",
        ]

        bench = result[0]
        assert bench["session_count"] == 2
        assert bench["total_sets"] == 3
        assert bench["best_1rm"] == 107.67
        assert bench["best_set_weight_kg"] == 85.0
        assert bench["best_set_reps"] == 8
        assert bench["history"] == [
            {
                "session_date": "2026-12-01",
                "peak_1rm": 101.33,
                "top_weight_kg": 80.0,
                "session_volume_kg": 1120.0,
            },
            {
                "session_date": "2026-12-08",
                "peak_1rm": 107.67,
                "top_weight_kg": 85.0,
                "session_volume_kg": 680.0,
            },
        ]


class TestProgressEndpointsAuth:
    def test_unauthenticated_progress_routes_return_401(self) -> None:
        client = TestClient(app)
        assert client.get("/api/progress/weighins").status_code == 401
        assert (
            client.post("/api/progress/weighins", json={"weight_kg": 80.0}).status_code
            == 401
        )
        assert client.get("/api/progress/strength").status_code == 401
        assert client.get("/api/progress/photos").status_code == 401
        assert client.post("/api/progress/photos").status_code == 401
