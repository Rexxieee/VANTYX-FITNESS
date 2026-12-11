import json
import logging
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from google.genai import errors

from app.config import Settings
from app.services import gemini_ai
from app.services.gemini_ai import (
    CoachAIError,
    MealAnalysisError,
    analyze_meal,
    generate_coach_reply,
    generate_weekly_checkin_report,
    generate_with_fallback,
    generate_workout_split,
)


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


def _make_api_error(status_code: int, message: str = "error") -> errors.APIError:
    payload = {"error": {"code": status_code, "message": message, "status": "ERR"}}
    if 400 <= status_code < 500:
        return errors.ClientError(status_code, payload)
    if 500 <= status_code < 600:
        return errors.ServerError(status_code, payload)
    return errors.APIError(status_code, payload)


def _sample_split_payload(days: int = 2) -> str:
    return json.dumps(
        {
            "days": [
                {
                    "day_name": f"Day {idx + 1}",
                    "day_order": idx,
                    "exercises": [
                        {
                            "name": f"Exercise {idx}-{ex_i}",
                            "muscle_group": "Chest" if ex_i % 2 == 0 else "Quads",
                            "target_sets": 3,
                            "min_reps": 8,
                            "max_reps": 10,
                            "rest_sec": 120 if ex_i < 2 else 60,
                            "is_lower_body": bool(ex_i % 2 == 1),
                        }
                        for ex_i in range(5)
                    ],
                }
                for idx in range(days)
            ]
        }
    )


def _sample_meal_payload() -> str:
    return json.dumps(
        {
            "meal_name": "White Rice, Stewed Beef & 2 Boiled Eggs",
            "kcal": 720,
            "protein_g": 42.0,
            "carbs_g": 78.0,
            "fat_g": 24.0,
            "confidence": "medium",
            "ai_notes": "Estimated 1.5 cups rice with 1 serving spoon tomato stew.",
        }
    )


@pytest.fixture(autouse=True)
def _pin_model_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(gemini_ai.settings, "GEMINI_MODEL_PRIMARY", "gemini-2.5-pro")
    monkeypatch.setattr(gemini_ai.settings, "GEMINI_MODEL_FALLBACK", "gemini-2.5-flash")


class TestModelSettings:
    def test_defaults_to_pro_primary_and_flash_fallback(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.delenv("GEMINI_MODEL_PRIMARY", raising=False)
        monkeypatch.delenv("GEMINI_MODEL_FALLBACK", raising=False)
        monkeypatch.delenv("GEMINI_MODEL", raising=False)

        cfg = Settings(
            _env_file=None,
            SUPABASE_URL="https://example.supabase.co",
            SUPABASE_SERVICE_ROLE_KEY="test-key",
        )
        assert cfg.GEMINI_MODEL_PRIMARY == "gemini-2.5-pro"
        assert cfg.GEMINI_MODEL_FALLBACK == "gemini-2.5-flash"

    def test_legacy_gemini_model_env_var_does_not_override_primary(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.delenv("GEMINI_MODEL_PRIMARY", raising=False)
        monkeypatch.setenv("GEMINI_MODEL", "gemini-2.5-flash")

        cfg = Settings(
            _env_file=None,
            SUPABASE_URL="https://example.supabase.co",
            SUPABASE_SERVICE_ROLE_KEY="test-key",
        )
        assert cfg.GEMINI_MODEL_PRIMARY == "gemini-2.5-pro"

    def test_explicit_primary_and_fallback_env_vars_are_honored(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setenv("GEMINI_MODEL_PRIMARY", "gemini-2.5-pro-custom")
        monkeypatch.setenv("GEMINI_MODEL_FALLBACK", "gemini-2.5-flash-custom")

        cfg = Settings(
            _env_file=None,
            SUPABASE_URL="https://example.supabase.co",
            SUPABASE_SERVICE_ROLE_KEY="test-key",
        )
        assert cfg.GEMINI_MODEL_PRIMARY == "gemini-2.5-pro-custom"
        assert cfg.GEMINI_MODEL_FALLBACK == "gemini-2.5-flash-custom"


class TestGenerateWithFallback:
    def test_primary_success_uses_pro_sets_timeout_and_logs(
        self, caplog: pytest.LogCaptureFixture
    ) -> None:
        client = _FakeGenAIClient(
            lambda model, contents, config: SimpleNamespace(text=f"ok:{model}")
        )
        with caplog.at_level(logging.INFO, logger=gemini_ai.__name__):
            response = generate_with_fallback(
                client=client,
                feature="meal_vision",
                contents="plate",
            )

        assert response.text == "ok:gemini-2.5-pro"
        assert [c["model"] for c in client.models.calls] == ["gemini-2.5-pro"]
        assert client.models.calls[0]["config"].http_options.timeout >= 60_000
        assert (
            "[VANTYX AI] feature=meal_vision model=gemini-2.5-pro fallback=False"
            in caplog.text
        )

    @pytest.mark.parametrize(
        "exc_factory",
        [
            lambda: _make_api_error(429, "RESOURCE_EXHAUSTED"),
            lambda: _make_api_error(500, "INTERNAL"),
            lambda: _make_api_error(503, "UNAVAILABLE"),
            lambda: _make_api_error(504, "DEADLINE_EXCEEDED"),
            lambda: _make_api_error(404, "NOT_FOUND"),
            lambda: TimeoutError("request timed out"),
            lambda: httpx.ReadTimeout("read timed out"),
        ],
    )
    def test_falls_back_to_flash_on_eligible_errors(
        self,
        exc_factory: Any,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        def handler(model: str, contents: Any, config: Any) -> Any:
            if model == "gemini-2.5-pro":
                raise exc_factory()
            return SimpleNamespace(text="ok:fallback")

        client = _FakeGenAIClient(handler)
        with caplog.at_level(logging.INFO, logger=gemini_ai.__name__):
            response = generate_with_fallback(
                client=client,
                feature="coach_chat",
                contents="hi",
            )

        assert response.text == "ok:fallback"
        assert [c["model"] for c in client.models.calls] == [
            "gemini-2.5-pro",
            "gemini-2.5-flash",
        ]
        assert (
            "[VANTYX AI] feature=coach_chat model=gemini-2.5-flash fallback=True"
            in caplog.text
        )

    @pytest.mark.parametrize("status_code", [400, 401, 403])
    def test_does_not_fallback_on_non_transient_client_errors(
        self, status_code: int
    ) -> None:
        client = _FakeGenAIClient(
            lambda model, contents, config: (_ for _ in ()).throw(
                _make_api_error(status_code, "CLIENT_ERROR")
            )
        )
        with pytest.raises(errors.APIError):
            generate_with_fallback(
                client=client,
                feature="meal_vision",
                contents="bad",
            )

        assert [c["model"] for c in client.models.calls] == ["gemini-2.5-pro"]

    def test_does_not_fallback_when_fallback_matches_primary(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(
            gemini_ai.settings, "GEMINI_MODEL_FALLBACK", "gemini-2.5-pro"
        )
        client = _FakeGenAIClient(
            lambda model, contents, config: (_ for _ in ()).throw(
                _make_api_error(429, "RESOURCE_EXHAUSTED")
            )
        )
        with pytest.raises(errors.APIError):
            generate_with_fallback(
                client=client,
                feature="workout_split",
                contents="split",
            )

        assert [c["model"] for c in client.models.calls] == ["gemini-2.5-pro"]


class TestFeatureProFirstAndFallback:
    @pytest.mark.parametrize("fail_code", [None, 429, 503])
    def test_meal_vision_uses_pro_first_and_falls_back_to_flash(
        self,
        fail_code: int | None,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        def handler(model: str, contents: Any, config: Any) -> Any:
            if fail_code is not None and model == "gemini-2.5-pro":
                raise _make_api_error(fail_code)
            return SimpleNamespace(parsed=None, text=_sample_meal_payload())

        client = _FakeGenAIClient(handler)
        monkeypatch.setattr(gemini_ai, "_get_genai_client", lambda: client)

        result = analyze_meal(
            description="White rice, stewed beef, 2 boiled eggs",
            image_bytes=b"fake-jpeg-bytes",
            image_mime_type="image/jpeg",
        )

        expected_models = (
            ["gemini-2.5-pro"]
            if fail_code is None
            else ["gemini-2.5-pro", "gemini-2.5-flash"]
        )
        assert [c["model"] for c in client.models.calls] == expected_models
        assert result["meal_name"] == "White Rice, Stewed Beef & 2 Boiled Eggs"
        assert result["kcal"] == 720

    def test_meal_vision_does_not_fallback_on_400(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        client = _FakeGenAIClient(
            lambda model, contents, config: (_ for _ in ()).throw(_make_api_error(400))
        )
        monkeypatch.setattr(gemini_ai, "_get_genai_client", lambda: client)

        with pytest.raises(MealAnalysisError):
            analyze_meal(description="Rice")

        assert [c["model"] for c in client.models.calls] == ["gemini-2.5-pro"]

    @pytest.mark.parametrize("fail_code", [None, 429, 503])
    def test_workout_split_uses_pro_first_and_falls_back_to_flash(
        self,
        fail_code: int | None,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        def handler(model: str, contents: Any, config: Any) -> Any:
            if fail_code is not None and model == "gemini-2.5-pro":
                raise _make_api_error(fail_code)
            return SimpleNamespace(parsed=None, text=_sample_split_payload(days=2))

        client = _FakeGenAIClient(handler)
        monkeypatch.setattr(gemini_ai, "_get_genai_client", lambda: client)

        templates, used_fallback = generate_workout_split(
            gym_days_per_week=2,
            goal="recomp",
            equipment="Commercial Gym",
            experience_level="Intermediate",
        )

        expected_models = (
            ["gemini-2.5-pro"]
            if fail_code is None
            else ["gemini-2.5-pro", "gemini-2.5-flash"]
        )
        assert [c["model"] for c in client.models.calls] == expected_models
        assert used_fallback is False
        assert len(templates) == 2

    def test_workout_split_uses_deterministic_fallback_when_both_models_fail(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        client = _FakeGenAIClient(
            lambda model, contents, config: (_ for _ in ()).throw(_make_api_error(503))
        )
        monkeypatch.setattr(gemini_ai, "_get_genai_client", lambda: client)

        templates, used_fallback = generate_workout_split(
            gym_days_per_week=3,
            goal="lean_bulk",
            equipment="Commercial Gym",
            experience_level="Intermediate",
        )

        assert [c["model"] for c in client.models.calls] == [
            "gemini-2.5-pro",
            "gemini-2.5-flash",
        ]
        assert used_fallback is True
        assert len(templates) == 3

    @pytest.mark.parametrize("fail_code", [None, 429, 503])
    def test_coach_reply_uses_pro_first_and_falls_back_to_flash(
        self,
        fail_code: int | None,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        def handler(model: str, contents: Any, config: Any) -> Any:
            if fail_code is not None and model == "gemini-2.5-pro":
                raise _make_api_error(fail_code)
            return SimpleNamespace(text=f"Coach reply from {model}")

        client = _FakeGenAIClient(handler)
        monkeypatch.setattr(gemini_ai, "_get_genai_client", lambda: client)

        reply = generate_coach_reply(
            user_message="How is my protein adherence?",
            context_snapshot={"profile": {"goal": "recomp"}},
            recent_history=[],
        )

        expected_models = (
            ["gemini-2.5-pro"]
            if fail_code is None
            else ["gemini-2.5-pro", "gemini-2.5-flash"]
        )
        assert [c["model"] for c in client.models.calls] == expected_models
        assert reply.startswith("Coach reply from ")

    def test_coach_reply_raises_on_non_transient_error_without_fallback(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        client = _FakeGenAIClient(
            lambda model, contents, config: (_ for _ in ()).throw(_make_api_error(400))
        )
        monkeypatch.setattr(gemini_ai, "_get_genai_client", lambda: client)

        with pytest.raises(CoachAIError):
            generate_coach_reply(
                user_message="Hi",
                context_snapshot={},
                recent_history=[],
            )

        assert [c["model"] for c in client.models.calls] == ["gemini-2.5-pro"]

    @pytest.mark.parametrize("fail_code", [None, 429, 503])
    def test_weekly_checkin_report_uses_pro_first_and_falls_back_to_flash(
        self,
        fail_code: int | None,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        def handler(model: str, contents: Any, config: Any) -> Any:
            if fail_code is not None and model == "gemini-2.5-pro":
                raise _make_api_error(fail_code)
            return SimpleNamespace(text=f"### 1) Scorecard Verdict\nReport from {model}")

        client = _FakeGenAIClient(handler)
        monkeypatch.setattr(gemini_ai, "_get_genai_client", lambda: client)

        report = generate_weekly_checkin_report(
            metrics={"recommended_kcal_delta": 0},
            profile={"goal": "recomp"},
            context_snapshot={},
        )

        expected_models = (
            ["gemini-2.5-pro"]
            if fail_code is None
            else ["gemini-2.5-pro", "gemini-2.5-flash"]
        )
        assert [c["model"] for c in client.models.calls] == expected_models
        assert "Scorecard Verdict" in report
