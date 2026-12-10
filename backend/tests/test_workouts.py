import pytest

from app.routers.workouts import (
    calculate_session_volume,
    count_session_prs,
    evaluate_is_pr,
)
from app.services import gemini_ai
from app.services.gemini_ai import build_fallback_split, generate_workout_split
from app.services.math_engine import calculate_epley_1rm

REQUIRED_EXERCISE_KEYS = {
    "name",
    "muscle_group",
    "target_sets",
    "min_reps",
    "max_reps",
    "rest_sec",
    "is_lower_body",
}


class TestFallbackSplitGeneration:
    @pytest.mark.parametrize(
        "days,expected_prefixes",
        [
            (2, ["Full Body A", "Full Body B"]),
            (4, ["Upper Body A", "Lower Body A", "Upper Body B", "Lower Body B"]),
            (5, ["Push", "Pull", "Legs", "Upper Body", "Lower Body"]),
            (6, ["Push A", "Pull A", "Legs A", "Push B", "Pull B", "Legs B"]),
        ],
    )
    def test_fallback_split_structure_for_supported_days(
        self, days: int, expected_prefixes: list[str]
    ) -> None:
        templates = build_fallback_split(
            gym_days_per_week=days,
            goal="lean_bulk",
            equipment="Commercial Gym",
            experience_level="Intermediate",
        )
        assert len(templates) == days
        assert [t["day_order"] for t in templates] == list(range(days))
        assert [t["day_name"] for t in templates] == expected_prefixes

        for day in templates:
            exercises = day["exercises"]
            assert 5 <= len(exercises) <= 6
            # Compound-first rest timing >= isolation rest timing at end of day
            assert exercises[0]["rest_sec"] >= 120
            assert exercises[-1]["rest_sec"] <= 90

            for ex in exercises:
                assert REQUIRED_EXERCISE_KEYS.issubset(ex.keys())
                assert ex["target_sets"] >= 1
                assert 1 <= ex["min_reps"] <= ex["max_reps"]
                assert isinstance(ex["is_lower_body"], bool)

    def test_equipment_adaptation_dumbbells_and_bodyweight(self) -> None:
        db_split = build_fallback_split(4, equipment="Dumbbells & Bench")
        bw_split = build_fallback_split(2, equipment="Home / Bodyweight")

        db_names = {ex["name"] for d in db_split for ex in d["exercises"]}
        bw_names = {ex["name"] for d in bw_split for ex in d["exercises"]}

        assert "Barbell Bench Press" not in db_names
        assert "Barbell Back Squat" not in bw_names

    def test_generate_workout_split_falls_back_when_no_api_key(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(gemini_ai, "_get_genai_client", lambda: None)
        templates, used_fallback = generate_workout_split(
            gym_days_per_week=4,
            goal="cut",
            equipment="Commercial Gym",
            experience_level="Intermediate",
        )
        assert used_fallback is True
        assert len(templates) == 4


class TestPRAndVolumeCalculations:
    def test_first_weighted_set_is_pr(self) -> None:
        est_1rm = calculate_epley_1rm(80.0, 8)
        assert evaluate_is_pr(est_1rm, weight_kg=80.0, prev_max_1rm=None) is True

    def test_zero_weight_first_set_is_not_pr(self) -> None:
        est_1rm = calculate_epley_1rm(0.0, 15)
        assert evaluate_is_pr(est_1rm, weight_kg=0.0, prev_max_1rm=None) is False

    def test_strictly_higher_1rm_triggers_pr(self) -> None:
        est_1rm = calculate_epley_1rm(100.0, 6)  # 120.0
        assert evaluate_is_pr(est_1rm, weight_kg=100.0, prev_max_1rm=119.5) is True
        assert evaluate_is_pr(est_1rm, weight_kg=100.0, prev_max_1rm=120.0) is False
        assert evaluate_is_pr(est_1rm, weight_kg=100.0, prev_max_1rm=125.0) is False

    def test_session_volume_and_pr_count(self) -> None:
        sets = [
            {"weight_kg": 80.0, "reps": 8, "is_pr": False},
            {"weight_kg": 82.5, "reps": 8, "is_pr": True},
            {"weight_kg": 60.25, "reps": 10, "is_pr": True},
        ]
        # 640 + 660 + 602.5 = 1902.5
        assert calculate_session_volume(sets) == 1902.5
        assert count_session_prs(sets) == 2

    def test_empty_session_volume_and_pr_count(self) -> None:
        assert calculate_session_volume([]) == 0.0
        assert count_session_prs([]) == 0
