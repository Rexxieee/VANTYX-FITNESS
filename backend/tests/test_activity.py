from datetime import date
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.routers import activity as activity_router
from app.routers.activity import _compute_activity_rollups
from app.services.checkin_engine import build_coach_context_snapshot
from app.services.math_engine import estimate_activity_metrics


class TestEstimateActivityMetrics:
    def test_default_biometrics_distance_and_kcal(self) -> None:
        # 10,000 steps at height 175cm -> stride = 175 * 0.415 / 100000 = 0.00072625 km -> 7.26 km
        # 10,000 steps at weight 70kg -> 10000 * 0.04 * (70/70) = 400 kcal
        result = estimate_activity_metrics(steps=10000)
        assert result == {
            "steps": 10000,
            "distance_km": 7.26,
            "active_kcal": 400,
        }

    def test_custom_biometrics_scaling(self) -> None:
        # height 180cm -> stride = 0.000747 km * 8000 = 5.98 km
        # weight 84kg -> 8000 * 0.04 * (84/70) = 384 kcal
        result = estimate_activity_metrics(
            steps=8000,
            weight_kg=84.0,
            height_cm=180.0,
        )
        assert result == {
            "steps": 8000,
            "distance_km": 5.98,
            "active_kcal": 384,
        }

    def test_explicit_distance_and_kcal_override_and_zero_clamp(self) -> None:
        result = estimate_activity_metrics(
            steps=-25,
            weight_kg=80.0,
            height_cm=180.0,
            distance_km=4.236,
            active_kcal=290,
        )
        assert result == {
            "steps": 0,
            "distance_km": 4.24,
            "active_kcal": 290,
        }


class TestActivityRollupsAndCoachContext:
    def test_rollups_compute_streak_and_7d_average(self) -> None:
        ref = date(2026, 12, 10)
        rows = [
            {"activity_date": "2026-12-07", "steps": 5000},
            {"activity_date": "2026-12-08", "steps": 8500},
            {"activity_date": "2026-12-09", "steps": 9200},
            {"activity_date": "2026-12-10", "steps": 8100},
        ]
        today_row, avg_7d, streak = _compute_activity_rollups(
            rows, daily_step_goal=8000, reference_date=ref
        )
        assert today_row["steps"] == 8100
        assert avg_7d == round((5000 + 8500 + 9200 + 8100) / 4)
        assert streak == 3

    def test_coach_context_includes_activity_14d_when_provided(self) -> None:
        today_iso = date.today().isoformat()
        snapshot = build_coach_context_snapshot(
            profile={"goal": "cut", "daily_step_goal": 10000},
            templates=[],
            sessions=[],
            recent_sets=[],
            meal_logs=[],
            weighins=[],
            latest_checkin=None,
            daily_activity=[
                {
                    "activity_date": today_iso,
                    "steps": 9400,
                    "distance_km": 6.8,
                    "active_kcal": 376,
                    "source": "apple_health",
                }
            ],
        )
        assert "activity_14d" in snapshot
        assert snapshot["activity_14d"]["today_steps"] == 9400
        assert snapshot["activity_14d"]["avg_7d_steps"] == 9400
        assert snapshot["activity_14d"]["daily_step_goal"] == 10000
        assert len(snapshot["activity_14d"]["recent_days"]) == 1


class TestActivityAuthAndWebhookGuards:
    def test_protected_activity_routes_return_401(self) -> None:
        client = TestClient(app)
        assert client.get("/api/activity/summary").status_code == 401
        assert (
            client.post("/api/activity/log", json={"steps": 1200}).status_code
            == 401
        )
        assert (
            client.put("/api/activity/goal", json={"daily_step_goal": 9000}).status_code
            == 401
        )
        assert client.get("/api/activity/sync-config").status_code == 401
        assert client.post("/api/activity/sync-token/rotate").status_code == 401

    def test_webhook_returns_401_when_token_missing(self) -> None:
        client = TestClient(app)
        res = client.post(
            "/api/activity/webhook",
            json={"steps": 4500, "source": "apple_health"},
        )
        assert res.status_code == 401

    def test_webhook_returns_401_when_token_invalid(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        class _EmptyQuery:
            def select(self, *_args: object) -> "_EmptyQuery":
                return self

            def eq(self, *_args: object) -> "_EmptyQuery":
                return self

            def limit(self, *_args: object) -> "_EmptyQuery":
                return self

            def execute(self) -> SimpleNamespace:
                return SimpleNamespace(data=[])

        class _MockSupabase:
            def table(self, _name: str) -> _EmptyQuery:
                return _EmptyQuery()

        monkeypatch.setattr(activity_router, "supabase", _MockSupabase())

        client = TestClient(app)
        res = client.post(
            "/api/activity/webhook",
            headers={"X-Sync-Token": "invalid-sync-token-0000"},
            json={"steps": 4500, "source": "android_sync"},
        )
        assert res.status_code == 401
