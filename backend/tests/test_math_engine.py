import pytest

from app.services.math_engine import (
    calculate_epley_1rm,
    calculate_macros,
    calculate_next_target,
    evaluate_weekly_calorie_adjustment,
)


class TestCalculateMacros:
    def test_recomp_male(self) -> None:
        result = calculate_macros(
            weight_kg=80.0,
            height_cm=180.0,
            age=25,
            sex="male",
            activity_level="moderate",
            goal="recomp",
        )
        assert result == {
            "bmr": 1805,
            "tdee": 2798,
            "target_kcal": 2798,
            "target_protein_g": 160,
            "target_carbs_g": 396,
            "target_fat_g": 64,
        }

    def test_cut_male(self) -> None:
        result = calculate_macros(
            weight_kg=80.0,
            height_cm=180.0,
            age=25,
            sex="male",
            activity_level="moderate",
            goal="cut",
        )
        assert result == {
            "bmr": 1805,
            "tdee": 2798,
            "target_kcal": 2398,
            "target_protein_g": 160,
            "target_carbs_g": 296,
            "target_fat_g": 64,
        }

    def test_lean_bulk_male(self) -> None:
        result = calculate_macros(
            weight_kg=80.0,
            height_cm=180.0,
            age=25,
            sex="male",
            activity_level="moderate",
            goal="lean_bulk",
        )
        assert result == {
            "bmr": 1805,
            "tdee": 2798,
            "target_kcal": 3048,
            "target_protein_g": 160,
            "target_carbs_g": 458,
            "target_fat_g": 64,
        }

    def test_cut_calorie_floor_and_female_bmr(self) -> None:
        result = calculate_macros(
            weight_kg=50.0,
            height_cm=155.0,
            age=30,
            sex="female",
            activity_level="sedentary",
            goal="cut",
        )
        assert result["bmr"] == 1158
        assert result["tdee"] == 1389
        assert result["target_kcal"] == 1500
        assert result["target_protein_g"] == 100
        assert result["target_fat_g"] == 40
        assert result["target_carbs_g"] == 185

    def test_carb_floor_applied_on_heavy_cut_at_calorie_floor(self) -> None:
        result = calculate_macros(
            weight_kg=100.0,
            height_cm=150.0,
            age=65,
            sex="female",
            activity_level="sedentary",
            goal="cut",
        )
        assert result["target_kcal"] == 1500
        assert result["target_protein_g"] == 200
        assert result["target_fat_g"] == 80
        assert result["target_carbs_g"] == 50

    def test_invalid_inputs_raise_value_error(self) -> None:
        with pytest.raises(ValueError):
            calculate_macros(80, 180, 25, "other", "moderate", "cut")
        with pytest.raises(ValueError):
            calculate_macros(80, 180, 25, "male", "extreme", "cut")
        with pytest.raises(ValueError):
            calculate_macros(80, 180, 25, "male", "moderate", "dirty_bulk")


class TestCalculateEpley1RM:
    def test_single_rep_returns_weight_itself(self) -> None:
        assert calculate_epley_1rm(140.0, 1) == 140.0

    def test_zero_or_negative_reps_clamps_to_weight(self) -> None:
        assert calculate_epley_1rm(100.256, 0) == 100.26

    def test_standard_multi_rep_epley(self) -> None:
        assert calculate_epley_1rm(100.0, 10) == 133.33
        assert calculate_epley_1rm(80.0, 6) == 96.0


class TestCalculateNextTarget:
    def test_empty_last_sets_returns_calibrate(self) -> None:
        result = calculate_next_target(
            last_sets=[],
            target_sets=3,
            min_reps=8,
            max_reps=12,
            is_lower_body=False,
        )
        assert result == {
            "status": "calibrate",
            "target_weight_kg": None,
            "target_reps": 8,
            "guidance": "Start conservative to log your baseline.",
        }

    def test_upper_body_weight_bump_plus_2_5kg(self) -> None:
        sets = [
            {"weight_kg": 80.0, "reps": 12, "rpe": 8.0},
            {"weight_kg": 80.0, "reps": 12, "rpe": 8.5},
            {"weight_kg": 80.0, "reps": 12, "rpe": None},
        ]
        result = calculate_next_target(
            last_sets=sets,
            target_sets=3,
            min_reps=8,
            max_reps=12,
            is_lower_body=False,
        )
        assert result == {
            "status": "increase_weight",
            "target_weight_kg": 82.5,
            "target_reps": 8,
            "guidance": "Hit all sets at top reps — add +2.5kg and build back up from 8 reps.",
        }

    def test_lower_body_weight_bump_plus_5_0kg(self) -> None:
        sets = [
            {"weight_kg": 120.0, "reps": 10, "rpe": 7.5},
            {"weight_kg": 120.0, "reps": 10, "rpe": 8.0},
            {"weight_kg": 120.0, "reps": 10, "rpe": 8.5},
        ]
        result = calculate_next_target(
            last_sets=sets,
            target_sets=3,
            min_reps=6,
            max_reps=10,
            is_lower_body=True,
        )
        assert result == {
            "status": "increase_weight",
            "target_weight_kg": 125.0,
            "target_reps": 6,
            "guidance": "Hit all sets at top reps — add +5.0kg and build back up from 6 reps.",
        }

    def test_rpe_above_8_5_holds_weight(self) -> None:
        sets = [
            {"weight_kg": 80.0, "reps": 12, "rpe": 8.0},
            {"weight_kg": 80.0, "reps": 12, "rpe": 8.5},
            {"weight_kg": 80.0, "reps": 12, "rpe": 9.0},
        ]
        result = calculate_next_target(
            last_sets=sets,
            target_sets=3,
            min_reps=8,
            max_reps=12,
            is_lower_body=False,
        )
        assert result == {
            "status": "increase_reps",
            "target_weight_kg": 80.0,
            "target_reps": 12,
            "guidance": "Hold 80.0kg and push for 12 reps across all sets.",
        }

    def test_incomplete_reps_holds_weight_and_targets_plus_one_rep(self) -> None:
        sets = [
            {"weight_kg": 75.0, "reps": 10, "rpe": 8.0},
            {"weight_kg": 75.0, "reps": 9, "rpe": 8.0},
            {"weight_kg": 75.0, "reps": 9, "rpe": 8.5},
        ]
        result = calculate_next_target(
            last_sets=sets,
            target_sets=3,
            min_reps=8,
            max_reps=12,
            is_lower_body=False,
        )
        assert result == {
            "status": "increase_reps",
            "target_weight_kg": 75.0,
            "target_reps": 11,
            "guidance": "Hold 75.0kg and push for 11 reps across all sets.",
        }

    def test_fewer_sets_than_target_holds_weight(self) -> None:
        sets = [
            {"weight_kg": 100.0, "reps": 10, "rpe": 8.0},
            {"weight_kg": 100.0, "reps": 10, "rpe": 8.0},
        ]
        result = calculate_next_target(
            last_sets=sets,
            target_sets=3,
            min_reps=6,
            max_reps=10,
            is_lower_body=True,
        )
        assert result["status"] == "increase_reps"
        assert result["target_weight_kg"] == 100.0
        assert result["target_reps"] == 10


class TestEvaluateWeeklyCalorieAdjustment:
    def test_low_adherence_guard_holds_calories(self) -> None:
        result = evaluate_weekly_calorie_adjustment(
            goal="lean_bulk",
            current_avg_kg=80.0,
            prev_avg_kg=80.0,
            adherence_pct=75.0,
        )
        assert result == {
            "delta": 0,
            "reason": "Adherence below 80% — hold calories steady and lock in consistency first.",
        }

    def test_lean_bulk_stalled_adds_150_kcal(self) -> None:
        result = evaluate_weekly_calorie_adjustment(
            goal="lean_bulk",
            current_avg_kg=80.1,
            prev_avg_kg=80.0,
            adherence_pct=90.0,
        )
        assert result == {
            "delta": 150,
            "reason": "Weight gain stalled under 0.15kg/week — bump +150 kcal.",
        }

    def test_lean_bulk_too_fast_trims_100_kcal(self) -> None:
        result = evaluate_weekly_calorie_adjustment(
            goal="lean_bulk",
            current_avg_kg=80.7,
            prev_avg_kg=80.0,
            adherence_pct=92.0,
        )
        assert result == {
            "delta": -100,
            "reason": "Gaining faster than 0.5kg/week — trim 100 kcal to keep gains lean.",
        }

    def test_lean_bulk_on_target_holds(self) -> None:
        result = evaluate_weekly_calorie_adjustment(
            goal="lean_bulk",
            current_avg_kg=80.3,
            prev_avg_kg=80.0,
            adherence_pct=88.0,
        )
        assert result == {
            "delta": 0,
            "reason": "Progress is right on target — keep calories unchanged.",
        }

    def test_cut_slowed_drops_150_kcal(self) -> None:
        result = evaluate_weekly_calorie_adjustment(
            goal="cut",
            current_avg_kg=79.9,
            prev_avg_kg=80.0,
            adherence_pct=85.0,
        )
        assert result == {
            "delta": -150,
            "reason": "Fat loss slowed under 0.25kg/week — drop 150 kcal.",
        }

    def test_cut_too_fast_adds_150_kcal(self) -> None:
        result = evaluate_weekly_calorie_adjustment(
            goal="cut",
            current_avg_kg=78.9,
            prev_avg_kg=80.0,
            adherence_pct=95.0,
        )
        assert result == {
            "delta": 150,
            "reason": "Losing faster than 0.9kg/week — add +150 kcal to protect muscle.",
        }

    def test_cut_on_target_holds(self) -> None:
        result = evaluate_weekly_calorie_adjustment(
            goal="cut",
            current_avg_kg=79.5,
            prev_avg_kg=80.0,
            adherence_pct=90.0,
        )
        assert result == {
            "delta": 0,
            "reason": "Progress is right on target — keep calories unchanged.",
        }

    def test_recomp_holds_when_adherent(self) -> None:
        result = evaluate_weekly_calorie_adjustment(
            goal="recomp",
            current_avg_kg=80.0,
            prev_avg_kg=80.0,
            adherence_pct=80.0,
        )
        assert result == {
            "delta": 0,
            "reason": "Progress is right on target — keep calories unchanged.",
        }
