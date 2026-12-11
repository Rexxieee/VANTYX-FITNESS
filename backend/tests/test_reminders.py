from datetime import date
from types import SimpleNamespace
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.dependencies import get_current_user
from app.main import app
from app.routers import reminders as reminders_router
from app.services.reminder_engine import evaluate_reminder_status


class _FakeQuery:
    def __init__(self, rows: list[dict[str, Any]]) -> None:
        self._rows = rows

    def select(self, *_args: object) -> "_FakeQuery":
        return self

    def eq(self, *_args: object) -> "_FakeQuery":
        return self

    def limit(self, *_args: object) -> "_FakeQuery":
        return self

    def execute(self) -> SimpleNamespace:
        return SimpleNamespace(data=self._rows)


class _FakeSupabase:
    def __init__(self, table_data: dict[str, list[dict[str, Any]]]) -> None:
        self._table_data = table_data

    def table(self, name: str) -> _FakeQuery:
        return _FakeQuery(self._table_data.get(name, []))


class TestEvaluateReminderStatus:
    def test_flags_all_pending_when_nothing_started_on_sunday(self) -> None:
        sunday = date(2026, 12, 13)
        result = evaluate_reminder_status(
            sessions=[],
            weighins=[],
            meal_logs=[],
            weekly_checkins=[],
            profile={"target_protein_g": 160},
            target_date=sunday,
            local_hour=18,
        )

        assert result["gym_started"] is False
        assert result["weigh_in_logged"] is False
        assert result["protein_on_track"] is False
        assert result["weekly_checkin_done"] is False
        assert result["weekly_checkin_due"] is True
        assert [(item["key"], item["route"]) for item in result["pending_items"]] == [
            ("gym", "/workout"),
            ("weigh_in", "/"),
            ("protein", "/diet"),
            ("weekly_checkin", "/coach"),
        ]

    def test_midweek_does_not_flag_weekly_checkin(self) -> None:
        friday = date(2026, 12, 11)
        result = evaluate_reminder_status(
            sessions=[],
            weighins=[],
            meal_logs=[],
            weekly_checkins=[],
            profile={"target_protein_g": 160},
            target_date=friday,
            local_hour=18,
        )

        assert result["weekly_checkin_done"] is False
        assert result["weekly_checkin_due"] is False
        assert [item["key"] for item in result["pending_items"]] == [
            "gym",
            "weigh_in",
            "protein",
        ]

    @pytest.mark.parametrize("completed", [False, True])
    def test_clears_gym_when_session_started_or_completed_today(
        self, completed: bool
    ) -> None:
        today = date(2026, 12, 11)
        # Prior day session should not satisfy today
        prior_only = evaluate_reminder_status(
            sessions=[{"session_date": "2026-12-10", "completed": True}],
            weighins=[{"weigh_date": "2026-12-11"}],
            meal_logs=[{"logged_date": "2026-12-11", "protein_g": 160}],
            weekly_checkins=[],
            profile={"target_protein_g": 160},
            target_date=today,
            local_hour=18,
        )
        assert prior_only["gym_started"] is False
        assert [item["key"] for item in prior_only["pending_items"]] == ["gym"]

        today_started = evaluate_reminder_status(
            sessions=[{"session_date": "2026-12-11", "completed": completed}],
            weighins=[{"weigh_date": "2026-12-11"}],
            meal_logs=[{"logged_date": "2026-12-11", "protein_g": 160}],
            weekly_checkins=[],
            profile={"target_protein_g": 160},
            target_date=today,
            local_hour=18,
        )
        assert today_started["gym_started"] is True
        assert today_started["pending_items"] == []

    def test_clears_weigh_in_once_logged_today(self) -> None:
        today = date(2026, 12, 11)
        result = evaluate_reminder_status(
            sessions=[{"session_date": "2026-12-11", "completed": True}],
            weighins=[{"weigh_date": "2026-12-11"}],
            meal_logs=[{"logged_date": "2026-12-11", "protein_g": 160}],
            weekly_checkins=[],
            profile={"target_protein_g": 160},
            target_date=today,
            local_hour=18,
        )
        assert result["weigh_in_logged"] is True
        assert result["pending_items"] == []

    def test_protein_check_respects_time_of_day_and_target(self) -> None:
        today = date(2026, 12, 11)
        base_kwargs = {
            "sessions": [{"session_date": "2026-12-11", "completed": True}],
            "weighins": [{"weigh_date": "2026-12-11"}],
            "weekly_checkins": [],
            "profile": {"target_protein_g": 160},
            "target_date": today,
        }

        # Morning with 1 meal logged (40g / 160g) -> on track so far
        morning = evaluate_reminder_status(
            meal_logs=[{"logged_date": "2026-12-11", "protein_g": 40.0}],
            local_hour=11,
            **base_kwargs,
        )
        assert morning["protein_on_track"] is True
        assert morning["pending_items"] == []

        # Late afternoon with same 40g / 160g (< 75%) -> behind
        afternoon_behind = evaluate_reminder_status(
            meal_logs=[{"logged_date": "2026-12-11", "protein_g": 40.0}],
            local_hour=17,
            **base_kwargs,
        )
        assert afternoon_behind["protein_on_track"] is False
        assert [item["key"] for item in afternoon_behind["pending_items"]] == [
            "protein"
        ]

        # Late afternoon once >= 75% logged -> cleared
        afternoon_caught_up = evaluate_reminder_status(
            meal_logs=[
                {"logged_date": "2026-12-11", "protein_g": 65.0},
                {"logged_date": "2026-12-11", "protein_g": 65.0},
            ],
            local_hour=17,
            **base_kwargs,
        )
        assert afternoon_caught_up["protein_on_track"] is True
        assert afternoon_caught_up["pending_items"] == []

    def test_clears_weekly_checkin_once_completed_for_current_week(self) -> None:
        sunday = date(2026, 12, 13)  # week starts Monday 2026-12-07
        result = evaluate_reminder_status(
            sessions=[{"session_date": "2026-12-13", "completed": True}],
            weighins=[{"weigh_date": "2026-12-13"}],
            meal_logs=[{"logged_date": "2026-12-13", "protein_g": 170}],
            weekly_checkins=[{"week_start_date": "2026-12-07"}],
            profile={"target_protein_g": 160},
            target_date=sunday,
            local_hour=19,
        )
        assert result["weekly_checkin_done"] is True
        assert result["weekly_checkin_due"] is False
        assert result["pending_items"] == []


class TestRemindersEndpoint:
    def test_unauthenticated_request_returns_401(self) -> None:
        client = TestClient(app)
        assert client.get("/api/reminders/status").status_code == 401

    def test_endpoint_flags_and_clears_based_on_user_logs(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        app.dependency_overrides[get_current_user] = lambda: "user-123"
        try:
            client = TestClient(app)

            # Nothing started/logged on Sunday 2026-12-13
            monkeypatch.setattr(
                reminders_router,
                "supabase",
                _FakeSupabase({"profiles": [{"target_protein_g": 150}]}),
            )
            pending_res = client.get(
                "/api/reminders/status?target_date=2026-12-13&local_hour=18"
            )
            assert pending_res.status_code == 200
            pending_body = pending_res.json()
            assert pending_body["gym_started"] is False
            assert pending_body["weigh_in_logged"] is False
            assert pending_body["protein_on_track"] is False
            assert pending_body["weekly_checkin_done"] is False
            assert pending_body["weekly_checkin_due"] is True
            assert len(pending_body["pending_items"]) == 4

            # Everything started/logged on Sunday 2026-12-13
            monkeypatch.setattr(
                reminders_router,
                "supabase",
                _FakeSupabase(
                    {
                        "profiles": [{"target_protein_g": 150}],
                        "workout_sessions": [
                            {"id": "s1", "session_date": "2026-12-13", "completed": False}
                        ],
                        "daily_weighins": [
                            {"id": "w1", "weigh_date": "2026-12-13"}
                        ],
                        "meal_logs": [
                            {"id": "m1", "logged_date": "2026-12-13", "protein_g": 155}
                        ],
                        "weekly_checkins": [
                            {"id": "c1", "week_start_date": "2026-12-07"}
                        ],
                    }
                ),
            )
            done_res = client.get(
                "/api/reminders/status?target_date=2026-12-13&local_hour=18"
            )
            assert done_res.status_code == 200
            done_body = done_res.json()
            assert done_body["gym_started"] is True
            assert done_body["weigh_in_logged"] is True
            assert done_body["protein_on_track"] is True
            assert done_body["weekly_checkin_done"] is True
            assert done_body["weekly_checkin_due"] is False
            assert done_body["pending_items"] == []
        finally:
            app.dependency_overrides.pop(get_current_user, None)
