from fastapi.testclient import TestClient

from app.dependencies import get_current_user
from app.main import app
from app.routers.diet import compute_daily_macro_summary


class TestDailyMacroSummaryMath:
    def test_partial_day_rollup_and_remaining(self) -> None:
        meals = [
            {
                "kcal": 830,
                "protein_g": 35.0,
                "carbs_g": 96.0,
                "fat_g": 31.0,
            },
            {
                "kcal": 230,
                "protein_g": 19.5,
                "carbs_g": 2.0,
                "fat_g": 16.0,
            },
        ]
        targets = {
            "target_kcal": 2400,
            "target_protein_g": 160,
            "target_carbs_g": 295,
            "target_fat_g": 64,
        }

        result = compute_daily_macro_summary(meals, targets)
        assert result["totals"] == {
            "kcal": 1060,
            "protein_g": 54.5,
            "carbs_g": 98.0,
            "fat_g": 47.0,
        }
        assert result["remaining"] == {
            "kcal": 1340,
            "protein_g": 105.5,
            "carbs_g": 197.0,
            "fat_g": 17.0,
        }
        assert result["delta"] == {
            "kcal": 1340,
            "protein_g": 105.5,
            "carbs_g": 197.0,
            "fat_g": 17.0,
        }

    def test_over_target_floors_remaining_at_zero_and_preserves_negative_delta(
        self,
    ) -> None:
        meals = [
            {"kcal": 1600, "protein_g": 110.0, "carbs_g": 150.0, "fat_g": 55.0},
            {"kcal": 1100, "protein_g": 70.5, "carbs_g": 100.0, "fat_g": 30.0},
        ]
        targets = {
            "target_kcal": 2400,
            "target_protein_g": 160,
            "target_carbs_g": 240,
            "target_fat_g": 64,
        }

        result = compute_daily_macro_summary(meals, targets)
        assert result["totals"] == {
            "kcal": 2700,
            "protein_g": 180.5,
            "carbs_g": 250.0,
            "fat_g": 85.0,
        }
        assert result["remaining"] == {
            "kcal": 0,
            "protein_g": 0.0,
            "carbs_g": 0.0,
            "fat_g": 0.0,
        }
        assert result["delta"] == {
            "kcal": -300,
            "protein_g": -20.5,
            "carbs_g": -10.0,
            "fat_g": -21.0,
        }

    def test_empty_meals_and_missing_profile_targets(self) -> None:
        result = compute_daily_macro_summary([], None)
        assert result["totals"] == {
            "kcal": 0,
            "protein_g": 0.0,
            "carbs_g": 0.0,
            "fat_g": 0.0,
        }
        assert result["targets"] == {
            "kcal": 0,
            "protein_g": 0.0,
            "carbs_g": 0.0,
            "fat_g": 0.0,
        }
        assert result["remaining"] == {
            "kcal": 0,
            "protein_g": 0.0,
            "carbs_g": 0.0,
            "fat_g": 0.0,
        }


class TestDietEndpointsAuthAndValidation:
    def test_unauthenticated_requests_return_401(self) -> None:
        client = TestClient(app)

        assert client.get("/api/diet/summary").status_code == 401
        assert client.post("/api/diet/analyze").status_code == 401
        assert (
            client.post(
                "/api/diet/meals",
                json={
                    "meal_name": "Boiled Eggs",
                    "kcal": 155,
                    "protein_g": 13,
                    "carbs_g": 1,
                    "fat_g": 11,
                    "source": "staple",
                },
            ).status_code
            == 401
        )

    def test_analyze_rejects_empty_photo_and_empty_description(self) -> None:
        app.dependency_overrides[get_current_user] = lambda: "test-user-id"
        try:
            client = TestClient(app)
            res = client.post("/api/diet/analyze", data={"description": "   "})
            assert res.status_code in (400, 422)
        finally:
            app.dependency_overrides.pop(get_current_user, None)

    def test_analyze_rejects_unsupported_image_mime_type(self) -> None:
        app.dependency_overrides[get_current_user] = lambda: "test-user-id"
        try:
            client = TestClient(app)
            res = client.post(
                "/api/diet/analyze",
                files={"photo": ("notes.txt", b"not-an-image", "text/plain")},
            )
            assert res.status_code == 400
        finally:
            app.dependency_overrides.pop(get_current_user, None)
