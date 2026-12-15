import json
import logging
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient
from google.genai import errors

from app.dependencies import get_current_user
from app.main import app
from app.routers import diet as diet_router
from app.services import gemini_ai
from app.services.gemini_ai import MealPlanError, generate_meal_plan


class _RecordingModels:
    def __init__(self, handler: Any) -> None:
        self.calls: list[dict[str, Any]] = []
        self._handler = handler

    def generate_content(self, *, model: str, contents: Any, config: Any = None) -> Any:
        self.calls.append({"model": model, "contents": contents, "config": config})
        return self._handler(model, contents, config)


class _FakeGenAIClient:
    def __init__(self, handler: Any) -> None:
        self.models = _RecordingModels(handler)


class _FakeSupabaseQuery:
    def __init__(
        self,
        table_name: str,
        store: dict[str, list[dict[str, Any]]],
        recorder: list[dict[str, Any]],
    ) -> None:
        self._table_name = table_name
        self._store = store
        self._recorder = recorder
        self._filters: dict[str, Any] = {}

    def select(self, *_args: Any, **_kwargs: Any) -> "_FakeSupabaseQuery":
        return self

    def eq(self, column: str, value: Any) -> "_FakeSupabaseQuery":
        self._filters[column] = value
        return self

    def order(self, *_args: Any, **_kwargs: Any) -> "_FakeSupabaseQuery":
        return self

    def limit(self, *_args: Any, **_kwargs: Any) -> "_FakeSupabaseQuery":
        return self

    def execute(self) -> SimpleNamespace:
        self._recorder.append(
            {"table": self._table_name, "filters": dict(self._filters)}
        )
        rows = self._store.get(self._table_name, [])
        filtered = [
            row
            for row in rows
            if all(row.get(col) == val for col, val in self._filters.items())
        ]
        return SimpleNamespace(data=filtered)


class _FakeSupabaseClient:
    def __init__(self, store: dict[str, list[dict[str, Any]]]) -> None:
        self.store = store
        self.queries: list[dict[str, Any]] = []

    def table(self, name: str) -> _FakeSupabaseQuery:
        return _FakeSupabaseQuery(name, self.store, self.queries)


def _make_api_error(status_code: int, message: str = "error") -> errors.APIError:
    payload = {"error": {"code": status_code, "message": message, "status": "ERR"}}
    if 400 <= status_code < 500:
        return errors.ClientError(status_code, payload)
    if 500 <= status_code < 600:
        return errors.ServerError(status_code, payload)
    return errors.APIError(status_code, payload)


def _sample_full_day_payload(
    *,
    mode: str = "full_day",
    target_calories: int = 2600,
    target_protein_g: float = 170.0,
    remaining_calories: int = 2600,
    remaining_protein_g: float = 170.0,
) -> str:
    return json.dumps(
        {
            "mode": mode,
            "goal_label": "Lean Bulk",
            "target_calories": target_calories,
            "target_protein_g": target_protein_g,
            "remaining_calories": remaining_calories,
            "remaining_protein_g": remaining_protein_g,
            "water_target_liters": 3.5,
            "coach_tip": "Anchor every plate around eggs, lean beef, or chicken and keep stew oil measured.",
            "meals": [
                {
                    "id": "breakfast-1",
                    "slot": "Breakfast",
                    "name": "Oats, Milk & 4 Boiled Eggs",
                    "timing": "Morning",
                    "portions": "1 cup rolled oats, 1 cup milk, 4 boiled eggs",
                    "calories": 650,
                    "protein_g": 42.0,
                    "carbs_g": 68.0,
                    "fat_g": 22.0,
                    "why_it_helps": "Slow-digesting carbs and complete egg protein kickstart muscle protein synthesis.",
                },
                {
                    "id": "lunch-1",
                    "slot": "Lunch",
                    "name": "White Rice, Light Tomato Stew & Grilled Chicken",
                    "timing": "Post-Workout",
                    "portions": "2 cups cooked white rice, 1 serving spoon stew, 200g grilled chicken breast",
                    "calories": 820,
                    "protein_g": 58.0,
                    "carbs_g": 98.0,
                    "fat_g": 18.0,
                    "why_it_helps": "Replenishes glycogen fast with lean complete protein for recovery.",
                },
                {
                    "id": "dinner-1",
                    "slot": "Dinner",
                    "name": "Honey Beans & Boiled Plantain with Lean Beef",
                    "timing": "Evening",
                    "portions": "1.5 cups cooked beans, 1 medium boiled plantain, 150g lean stewed beef",
                    "calories": 710,
                    "protein_g": 48.0,
                    "carbs_g": 82.0,
                    "fat_g": 18.0,
                    "why_it_helps": "High fiber and sustained amino acid release overnight.",
                },
            ],
            "fruits": [
                {
                    "id": "fruit-1",
                    "slot": "Fruit",
                    "name": "Ripe Banana",
                    "timing": "Pre-Workout",
                    "portions": "2 medium bananas",
                    "calories": 210,
                    "protein_g": 2.5,
                    "carbs_g": 54.0,
                    "fat_g": 0.6,
                    "why_it_helps": "Fast potassium and glucose boost 30–45 minutes before lifting.",
                },
                {
                    "id": "fruit-2",
                    "slot": "Fruit",
                    "name": "Fresh Watermelon & Cucumber Bowl",
                    "timing": "Hydration",
                    "portions": "2 cups diced watermelon + half medium cucumber",
                    "calories": 100,
                    "protein_g": 2.0,
                    "carbs_g": 24.0,
                    "fat_g": 0.4,
                    "why_it_helps": "L-citrulline and electrolytes support blood flow and hydration.",
                },
            ],
            "snacks": [
                {
                    "id": "snack-1",
                    "slot": "Snack",
                    "name": "Plain Greek Yogurt & Roasted Groundnuts",
                    "timing": "Afternoon",
                    "portions": "200g plain Greek yogurt + 2 tbsp roasted groundnuts",
                    "calories": 240,
                    "protein_g": 21.0,
                    "carbs_g": 12.0,
                    "fat_g": 11.0,
                    "why_it_helps": "Convenient protein top-up between meals without heavy cooking.",
                }
            ],
            "grocery_list": [
                {"item": "Eggs (1 crate)", "quantity": "30 pieces", "category": "Proteins"},
                {"item": "Chicken Breast", "quantity": "1.4 kg", "category": "Proteins"},
                {"item": "White Rice", "quantity": "2 kg", "category": "Carbs & Staples"},
                {"item": "Honey Beans", "quantity": "1 kg", "category": "Carbs & Staples"},
                {"item": "Bananas", "quantity": "1 bunch", "category": "Fruits & Hydration"},
                {"item": "Watermelon", "quantity": "1 large", "category": "Fruits & Hydration"},
                {"item": "Roasted Groundnuts", "quantity": "300 g", "category": "Extras"},
            ],
        }
    )


def _sample_eat_next_payload() -> str:
    return json.dumps(
        {
            "mode": "eat_next",
            "goal_label": "Body Recomp",
            # Deliberately drifted to verify authoritative server macro math overrides Gemini drift
            "target_calories": 3100,
            "target_protein_g": 225.0,
            "remaining_calories": 1111,
            "remaining_protein_g": 111.0,
            "water_target_liters": 3.4,
            "coach_tip": "Focus on lean protein first so you close your protein gap without exceeding calories.",
            "meals": [
                {
                    "id": "next-meal-1",
                    "slot": "Dinner",
                    "name": "Boiled Yam, Egg Sauce & Lean Stewed Beef",
                    "timing": "Post-Workout",
                    "portions": "4 slices boiled yam, 2 eggs, 150g lean beef in light tomato stew",
                    "calories": 760,
                    "protein_g": 56.0,
                    "carbs_g": 82.0,
                    "fat_g": 20.0,
                    "why_it_helps": "Hits a big chunk of your remaining protein while staying crisp on calories.",
                }
            ],
            "fruits": [
                {
                    "id": "next-fruit-1",
                    "slot": "Fruit",
                    "name": "Fresh Pawpaw Cubes",
                    "timing": "Digestion",
                    "portions": "1.5 cups diced pawpaw",
                    "calories": 95,
                    "protein_g": 1.2,
                    "carbs_g": 24.0,
                    "fat_g": 0.3,
                    "why_it_helps": "Papain enzymes aid evening protein digestion plus vitamin C for recovery.",
                }
            ],
            "snacks": [
                {
                    "id": "next-snack-1",
                    "slot": "Snack",
                    "name": "2 Boiled Eggs",
                    "timing": "Evening Top-Up",
                    "portions": "2 large boiled eggs",
                    "calories": 155,
                    "protein_g": 13.0,
                    "carbs_g": 1.0,
                    "fat_g": 11.0,
                    "why_it_helps": "Cleanly seals the final protein gap before bed.",
                }
            ],
            "grocery_list": [
                {"item": "Eggs", "quantity": "6 pieces", "category": "Proteins"},
                {"item": "Pawpaw", "quantity": "1 medium", "category": "Fruits & Hydration"},
            ],
        }
    )


@pytest.fixture(autouse=True)
def _pin_model_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(gemini_ai.settings, "GEMINI_MODEL_PRIMARY", "gemini-2.5-pro")
    monkeypatch.setattr(gemini_ai.settings, "GEMINI_MODEL_FALLBACK", "gemini-2.5-flash")


class TestGenerateMealPlanService:
    def test_full_day_uses_pro_primary_logs_and_passes_preferences(
        self,
        monkeypatch: pytest.MonkeyPatch,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        client = _FakeGenAIClient(
            lambda model, contents, config: SimpleNamespace(
                parsed=None,
                text=_sample_full_day_payload(),
            )
        )
        monkeypatch.setattr(gemini_ai, "_get_genai_client", lambda: client)

        with caplog.at_level(logging.INFO, logger=gemini_ai.__name__):
            result = generate_meal_plan(
                mode="full_day",
                goal="lean_bulk",
                target_calories=2600,
                target_protein_g=170.0,
                remaining_calories=2600,
                remaining_protein_g=170.0,
                weight_kg=80.0,
                preferences="Budget-friendly, no fish, I have rice and eggs",
            )

        assert [c["model"] for c in client.models.calls] == ["gemini-2.5-pro"]
        prompt_sent = client.models.calls[0]["contents"]
        assert "Budget-friendly, no fish, I have rice and eggs" in prompt_sent
        assert "MODE: full_day" in prompt_sent
        assert (
            "[VANTYX AI] feature=meal_plan model=gemini-2.5-pro fallback=False"
            in caplog.text
        )

        assert result["mode"] == "full_day"
        assert result["goal_label"] == "Lean Bulk"
        assert result["target_calories"] == 2600
        assert result["target_protein_g"] == 170.0
        assert result["water_target_liters"] == 3.5
        assert len(result["meals"]) == 3
        assert len(result["fruits"]) == 2
        assert len(result["snacks"]) == 1
        assert len(result["grocery_list"]) == 7

    @pytest.mark.parametrize("fail_code", [429, 503])
    def test_falls_back_to_flash_via_generate_with_fallback(
        self,
        fail_code: int,
        monkeypatch: pytest.MonkeyPatch,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        def handler(model: str, contents: Any, config: Any) -> Any:
            if model == "gemini-2.5-pro":
                raise _make_api_error(fail_code)
            return SimpleNamespace(parsed=None, text=_sample_full_day_payload())

        client = _FakeGenAIClient(handler)
        monkeypatch.setattr(gemini_ai, "_get_genai_client", lambda: client)

        with caplog.at_level(logging.INFO, logger=gemini_ai.__name__):
            result = generate_meal_plan(
                mode="full_day",
                goal="cut",
                target_calories=1950,
                target_protein_g=160.0,
                remaining_calories=1950,
                remaining_protein_g=160.0,
            )

        assert [c["model"] for c in client.models.calls] == [
            "gemini-2.5-pro",
            "gemini-2.5-flash",
        ]
        assert (
            "[VANTYX AI] feature=meal_plan model=gemini-2.5-flash fallback=True"
            in caplog.text
        )
        assert result["goal_label"] == "Fat Loss Cut"
        assert result["target_calories"] == 1950
        assert result["target_protein_g"] == 160.0

    def test_does_not_fallback_on_400_and_raises_meal_plan_error(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        client = _FakeGenAIClient(
            lambda model, contents, config: (_ for _ in ()).throw(_make_api_error(400))
        )
        monkeypatch.setattr(gemini_ai, "_get_genai_client", lambda: client)

        with pytest.raises(MealPlanError) as exc_info:
            generate_meal_plan(
                mode="full_day",
                goal="recomp",
                target_calories=2200,
                target_protein_g=150.0,
                remaining_calories=2200,
                remaining_protein_g=150.0,
            )

        assert exc_info.value.status_code == 502
        assert [c["model"] for c in client.models.calls] == ["gemini-2.5-pro"]

    def test_missing_api_key_raises_503(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr(gemini_ai, "_get_genai_client", lambda: None)

        with pytest.raises(MealPlanError) as exc_info:
            generate_meal_plan(
                mode="full_day",
                goal="recomp",
                target_calories=2200,
                target_protein_g=150.0,
                remaining_calories=2200,
                remaining_protein_g=150.0,
            )

        assert exc_info.value.status_code == 503

    def test_deduplicates_duplicate_entry_ids(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        raw = json.loads(_sample_full_day_payload())
        raw["meals"][0]["id"] = "dup-id"
        raw["meals"][1]["id"] = "dup-id"
        raw["fruits"][0]["id"] = "dup-id"

        client = _FakeGenAIClient(
            lambda model, contents, config: SimpleNamespace(
                parsed=None,
                text=json.dumps(raw),
            )
        )
        monkeypatch.setattr(gemini_ai, "_get_genai_client", lambda: client)

        result = generate_meal_plan(
            mode="full_day",
            goal="recomp",
            target_calories=2200,
            target_protein_g=150.0,
            remaining_calories=2200,
            remaining_protein_g=150.0,
        )

        all_ids = (
            [m["id"] for m in result["meals"]]
            + [f["id"] for f in result["fruits"]]
            + [s["id"] for s in result["snacks"]]
        )
        assert len(all_ids) == len(set(all_ids))


class TestMealPlanRouterEndpoint:
    def test_unauthenticated_request_returns_401(self) -> None:
        client = TestClient(app)
        res = client.post("/api/diet/meal-plan", json={"mode": "full_day"})
        assert res.status_code == 401

    def test_invalid_target_date_returns_400(self) -> None:
        app.dependency_overrides[get_current_user] = lambda: "user-123"
        try:
            client = TestClient(app)
            res = client.post(
                "/api/diet/meal-plan",
                json={"mode": "eat_next", "target_date": "15-12-2026"},
            )
            assert res.status_code == 400
        finally:
            app.dependency_overrides.pop(get_current_user, None)

    def test_full_day_endpoint_pulls_profile_and_returns_blueprint(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        fake_db = _FakeSupabaseClient(
            {
                "profiles": [
                    {
                        "id": "user-123",
                        "goal": "lean_bulk",
                        "weight_kg": 78.5,
                        "target_kcal": 2750,
                        "target_protein_g": 165,
                        "target_carbs_g": 340,
                        "target_fat_g": 78,
                        "activity_level": "active",
                        "gym_days_per_week": 5,
                    }
                ]
            }
        )
        fake_genai = _FakeGenAIClient(
            lambda model, contents, config: SimpleNamespace(
                parsed=None,
                text=_sample_full_day_payload(),
            )
        )

        monkeypatch.setattr(diet_router, "supabase", fake_db)
        monkeypatch.setattr(gemini_ai, "_get_genai_client", lambda: fake_genai)
        app.dependency_overrides[get_current_user] = lambda: "user-123"

        try:
            client = TestClient(app)
            res = client.post(
                "/api/diet/meal-plan",
                json={
                    "mode": "full_day",
                    "preferences": "Budget-friendly, no fish",
                    "target_date": "2026-12-15",
                },
            )
            assert res.status_code == 200
            body = res.json()

            assert body["mode"] == "full_day"
            assert body["goal_label"] == "Lean Bulk"
            assert body["target_calories"] == 2750
            assert body["target_protein_g"] == 165.0
            assert body["remaining_calories"] == 2750
            assert body["remaining_protein_g"] == 165.0
            assert body["water_target_liters"] == 3.5
            assert len(body["meals"]) == 3
            assert len(body["fruits"]) == 2
            assert len(body["snacks"]) == 1
            assert len(body["grocery_list"]) == 7

            # full_day should only query profiles (no meal_logs query required)
            assert [q["table"] for q in fake_db.queries] == ["profiles"]
            assert [c["model"] for c in fake_genai.models.calls] == ["gemini-2.5-pro"]
        finally:
            app.dependency_overrides.pop(get_current_user, None)

    def test_eat_next_computes_exact_remaining_macro_math(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        fake_db = _FakeSupabaseClient(
            {
                "profiles": [
                    {
                        "id": "user-eat-next",
                        "goal": "recomp",
                        "weight_kg": 76.0,
                        "target_kcal": 2400,
                        "target_protein_g": 160,
                        "target_carbs_g": 260,
                        "target_fat_g": 70,
                        "activity_level": "moderate",
                        "gym_days_per_week": 4,
                    }
                ],
                "meal_logs": [
                    {
                        "user_id": "user-eat-next",
                        "logged_date": "2026-12-15",
                        "meal_name": "White Rice & Stewed Beef",
                        "kcal": 850,
                        "protein_g": 45.5,
                        "carbs_g": 95.0,
                        "fat_g": 30.0,
                    },
                    {
                        "user_id": "user-eat-next",
                        "logged_date": "2026-12-15",
                        "meal_name": "3 Boiled Eggs & Banana",
                        "kcal": 340,
                        "protein_g": 21.0,
                        "carbs_g": 29.0,
                        "fat_g": 16.0,
                    },
                    # Different date should be excluded
                    {
                        "user_id": "user-eat-next",
                        "logged_date": "2026-12-14",
                        "meal_name": "Yesterday Jollof",
                        "kcal": 900,
                        "protein_g": 50.0,
                        "carbs_g": 100.0,
                        "fat_g": 30.0,
                    },
                ],
            }
        )
        fake_genai = _FakeGenAIClient(
            lambda model, contents, config: SimpleNamespace(
                parsed=None,
                text=_sample_eat_next_payload(),
            )
        )

        monkeypatch.setattr(diet_router, "supabase", fake_db)
        monkeypatch.setattr(gemini_ai, "_get_genai_client", lambda: fake_genai)
        app.dependency_overrides[get_current_user] = lambda: "user-eat-next"

        try:
            client = TestClient(app)
            res = client.post(
                "/api/diet/meal-plan",
                json={
                    "mode": "eat_next",
                    "preferences": "I have yam, eggs, and pawpaw",
                    "target_date": "2026-12-15",
                },
            )
            assert res.status_code == 200
            body = res.json()

            # Logged today = 850 + 340 = 1190 kcal; 45.5 + 21.0 = 66.5g protein
            # Remaining = 2400 - 1190 = 1210 kcal; 160.0 - 66.5 = 93.5g protein
            assert body["mode"] == "eat_next"
            assert body["goal_label"] == "Body Recomp"
            assert body["target_calories"] == 2400
            assert body["target_protein_g"] == 160.0
            assert body["remaining_calories"] == 1210
            assert body["remaining_protein_g"] == 93.5
            assert len(body["meals"]) == 1
            assert len(body["fruits"]) == 1

            # Verify meal_logs was queried with the exact target_date
            assert [q["table"] for q in fake_db.queries] == ["profiles", "meal_logs"]
            assert fake_db.queries[1]["filters"] == {
                "user_id": "user-eat-next",
                "logged_date": "2026-12-15",
            }

            # Verify Gemini prompt received the exact remaining macros & logged meal context
            prompt_sent = fake_genai.models.calls[0]["contents"]
            assert "1210 kcal" in prompt_sent
            assert "93.5g protein" in prompt_sent
            assert "White Rice & Stewed Beef" in prompt_sent
            assert "Yesterday Jollof" not in prompt_sent
        finally:
            app.dependency_overrides.pop(get_current_user, None)

    def test_eat_next_floors_remaining_at_zero_when_over_target(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        fake_db = _FakeSupabaseClient(
            {
                "profiles": [
                    {
                        "id": "user-over",
                        "goal": "cut",
                        "weight_kg": 72.0,
                        "target_kcal": 1900,
                        "target_protein_g": 150,
                    }
                ],
                "meal_logs": [
                    {
                        "user_id": "user-over",
                        "logged_date": "2026-12-15",
                        "meal_name": "Big Feast",
                        "kcal": 2250,
                        "protein_g": 175.0,
                        "carbs_g": 210.0,
                        "fat_g": 75.0,
                    }
                ],
            }
        )
        fake_genai = _FakeGenAIClient(
            lambda model, contents, config: SimpleNamespace(
                parsed=None,
                text=_sample_eat_next_payload(),
            )
        )

        monkeypatch.setattr(diet_router, "supabase", fake_db)
        monkeypatch.setattr(gemini_ai, "_get_genai_client", lambda: fake_genai)
        app.dependency_overrides[get_current_user] = lambda: "user-over"

        try:
            client = TestClient(app)
            res = client.post(
                "/api/diet/meal-plan",
                json={"mode": "eat_next", "target_date": "2026-12-15"},
            )
            assert res.status_code == 200
            body = res.json()
            assert body["remaining_calories"] == 0
            assert body["remaining_protein_g"] == 0.0
        finally:
            app.dependency_overrides.pop(get_current_user, None)
