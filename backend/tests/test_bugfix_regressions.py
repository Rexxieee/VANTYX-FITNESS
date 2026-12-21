from datetime import date, timedelta
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from supabase_auth.errors import AuthApiError, AuthRetryableError

from app import dependencies
from app.db import fetch_all_rows
from app.dependencies import get_current_user
from app.main import app
from app.routers import activity as activity_router
from app.routers import coach as coach_router
from app.routers import diet as diet_router
from app.routers import progress as progress_router
from app.routers import workouts as workouts_router
from app.services import gemini_ai


class TestAuthTransientErrorHandling:
    def test_transient_auth_errors_return_503_not_401(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        class _FakeAuth:
            def __init__(self, exc: Exception) -> None:
                self._exc = exc

            def get_user(self, _token: str) -> Any:
                raise self._exc

        client = TestClient(app)
        for exc in (
            AuthRetryableError("Upstream timeout", 504),
            httpx.ConnectTimeout("timed out"),
            AuthApiError("Internal error", 500, None),
        ):
            monkeypatch.setattr(
                dependencies, "supabase", SimpleNamespace(auth=_FakeAuth(exc))
            )
            res = client.get(
                "/api/profile",
                headers={"Authorization": "Bearer valid-looking-token"},
            )
            assert res.status_code == 503

    def test_invalid_jwt_still_returns_401(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        class _FakeAuth:
            def get_user(self, _token: str) -> Any:
                raise AuthApiError("Invalid JWT", 401, None)

        monkeypatch.setattr(
            dependencies, "supabase", SimpleNamespace(auth=_FakeAuth())
        )
        client = TestClient(app)
        res = client.get(
            "/api/profile",
            headers={"Authorization": "Bearer expired-token"},
        )
        assert res.status_code == 401


class TestPaginationHelper:
    def test_fetch_all_rows_paginates_past_1000_row_cap(self) -> None:
        dataset = [{"id": i} for i in range(2350)]

        class _PagedQuery:
            def __init__(self) -> None:
                self._start = 0
                self._end = 999

            def range(self, start: int, end: int) -> "_PagedQuery":
                self._start = start
                self._end = end
                return self

            def execute(self) -> SimpleNamespace:
                return SimpleNamespace(data=dataset[self._start : self._end + 1])

        rows = fetch_all_rows(_PagedQuery, page_size=1000)
        assert len(rows) == 2350
        assert rows[0]["id"] == 0
        assert rows[-1]["id"] == 2349


class TestDietSecurityAndCleanup:
    @pytest.mark.parametrize(
        "bad_path",
        [
            "user-1/../user-2/secret.jpg",
            "../user-1/photo.jpg",
            "/user-1/photo.jpg",
            "user-1//photo.jpg",
            "user-1\\photo.jpg",
            "user-1/sub/photo.jpg",
            "other-user/photo.jpg",
        ],
    )
    def test_create_meal_log_blocks_path_traversal(self, bad_path: str) -> None:
        app.dependency_overrides[get_current_user] = lambda: "user-1"
        try:
            client = TestClient(app)
            res = client.post(
                "/api/diet/meals",
                json={
                    "meal_name": "Rice",
                    "kcal": 300,
                    "protein_g": 10,
                    "carbs_g": 50,
                    "fat_g": 5,
                    "source": "vision",
                    "photo_path": bad_path,
                },
            )
            assert res.status_code == 403
        finally:
            app.dependency_overrides.pop(get_current_user, None)

    def test_analyze_cleans_up_uploaded_photo_when_ai_fails(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        removed_paths: list[str] = []

        class _FakeBucket:
            def upload(self, **_kwargs: Any) -> None:
                return None

            def create_signed_url(self, path: str, _ttl: int) -> dict[str, str]:
                return {"signedURL": f"https://signed/{path}"}

            def remove(self, paths: list[str]) -> None:
                removed_paths.extend(paths)

        class _FakeStorage:
            def from_(self, _bucket: str) -> _FakeBucket:
                return _FakeBucket()

        monkeypatch.setattr(
            diet_router, "supabase", SimpleNamespace(storage=_FakeStorage())
        )
        monkeypatch.setattr(
            diet_router,
            "analyze_meal",
            lambda **_kwargs: (_ for _ in ()).throw(
                diet_router.MealAnalysisError("Gemini unavailable", status_code=502)
            ),
        )
        app.dependency_overrides[get_current_user] = lambda: "user-clean"
        try:
            client = TestClient(app)
            res = client.post(
                "/api/diet/analyze",
                files={"photo": ("plate.jpg", b"\xff\xd8\xff\xe0test", "image/jpeg")},
            )
            assert res.status_code == 502
            assert len(removed_paths) == 1
            assert removed_paths[0].startswith("user-clean/")
        finally:
            app.dependency_overrides.pop(get_current_user, None)

    def test_analyze_rejects_oversized_photo_with_413(self) -> None:
        app.dependency_overrides[get_current_user] = lambda: "user-size"
        try:
            client = TestClient(app)
            oversized = b"x" * (diet_router.MAX_PHOTO_SIZE_BYTES + 1024)
            res = client.post(
                "/api/diet/analyze",
                files={"photo": ("huge.jpg", oversized, "image/jpeg")},
            )
            assert res.status_code == 413
        finally:
            app.dependency_overrides.pop(get_current_user, None)


class TestWorkoutsFixes:
    def test_log_set_filters_null_est_1rm_and_orders_nulls_last(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        recorded_calls: list[tuple[str, Any]] = []

        class _FakeQuery:
            def __init__(self, table: str) -> None:
                self._table = table
                self._op = "select"
                self._payload: dict[str, Any] = {}

            @property
            def not_(self) -> "_FakeQuery":
                recorded_calls.append(("not_", True))
                return self

            def select(self, *_args: Any) -> "_FakeQuery":
                return self

            def insert(self, payload: dict[str, Any]) -> "_FakeQuery":
                self._op = "insert"
                self._payload = payload
                return self

            def eq(self, *_args: Any) -> "_FakeQuery":
                return self

            def is_(self, col: str, val: str) -> "_FakeQuery":
                recorded_calls.append(("is_", (col, val)))
                return self

            def order(self, col: str, **kwargs: Any) -> "_FakeQuery":
                recorded_calls.append(("order", (col, kwargs)))
                return self

            def limit(self, *_args: Any) -> "_FakeQuery":
                return self

            def execute(self) -> SimpleNamespace:
                if self._table == "workout_sessions":
                    return SimpleNamespace(data=[{"id": "sess-1"}])
                if self._table == "workout_sets" and self._op == "select":
                    return SimpleNamespace(data=[{"est_1rm": 120.0}])
                return SimpleNamespace(
                    data=[
                        {
                            "id": "set-1",
                            "created_at": "2026-12-20T10:00:00Z",
                            **self._payload,
                        }
                    ]
                )

        monkeypatch.setattr(
            workouts_router,
            "supabase",
            SimpleNamespace(table=lambda name: _FakeQuery(name)),
        )
        app.dependency_overrides[get_current_user] = lambda: "user-1"
        try:
            client = TestClient(app)
            res = client.post(
                "/api/workouts/sessions/sess-1/sets",
                json={
                    "exercise_name": "Barbell Bench Press",
                    "set_number": 1,
                    "weight_kg": 80,
                    "reps": 8,
                },
            )
            assert res.status_code == 201
            assert res.json()["is_pr"] is False
            assert ("not_", True) in recorded_calls
            assert ("is_", ("est_1rm", "null")) in recorded_calls
            assert (
                "order",
                ("est_1rm", {"desc": True, "nullsfirst": False}),
            ) in recorded_calls
        finally:
            app.dependency_overrides.pop(get_current_user, None)

    def test_discard_session_rejects_completed_and_deletes_active(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        sessions = {
            "done-1": {"id": "done-1", "completed": True},
            "active-1": {"id": "active-1", "completed": False},
        }
        deleted_ids: list[str] = []

        class _FakeQuery:
            def __init__(self) -> None:
                self._op = "select"
                self._id = ""

            def select(self, *_args: Any) -> "_FakeQuery":
                return self

            def delete(self) -> "_FakeQuery":
                self._op = "delete"
                return self

            def eq(self, col: str, val: Any) -> "_FakeQuery":
                if col == "id":
                    self._id = str(val)
                return self

            def limit(self, *_args: Any) -> "_FakeQuery":
                return self

            def execute(self) -> SimpleNamespace:
                if self._op == "delete":
                    deleted_ids.append(self._id)
                    return SimpleNamespace(data=[{"id": self._id}])
                row = sessions.get(self._id)
                return SimpleNamespace(data=[row] if row else [])

        monkeypatch.setattr(
            workouts_router,
            "supabase",
            SimpleNamespace(table=lambda _name: _FakeQuery()),
        )
        app.dependency_overrides[get_current_user] = lambda: "user-1"
        try:
            client = TestClient(app)
            assert client.delete("/api/workouts/sessions/done-1").status_code == 400
            ok = client.delete("/api/workouts/sessions/active-1")
            assert ok.status_code == 200
            assert ok.json() == {"deleted": True, "id": "active-1"}
            assert deleted_ids == ["active-1"]
        finally:
            app.dependency_overrides.pop(get_current_user, None)


class TestProgressWeighinLookbackAndActivityFixes:
    def test_weighin_summary_uses_6_day_lookback_for_earliest_visible_point(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        # Requesting days=7 ending 2026-12-10 -> visible window [2026-12-04 .. 2026-12-10].
        # Dec 1 weight (80.0) is in the 6-day lookback and should affect Dec 4's rolling avg (80.0 + 82.0)/2 = 81.0.
        rows = [
            {"id": "w1", "weigh_date": "2026-12-01", "weight_kg": 80.0},
            {"id": "w2", "weigh_date": "2026-12-04", "weight_kg": 82.0},
            {"id": "w3", "weigh_date": "2026-12-10", "weight_kg": 82.0},
        ]

        class _FakeQuery:
            def select(self, *_args: Any) -> "_FakeQuery":
                return self

            def eq(self, *_args: Any) -> "_FakeQuery":
                return self

            def gte(self, *_args: Any) -> "_FakeQuery":
                return self

            def order(self, *_args: Any, **_kwargs: Any) -> "_FakeQuery":
                return self

            def execute(self) -> SimpleNamespace:
                return SimpleNamespace(data=rows)

        monkeypatch.setattr(
            progress_router,
            "supabase",
            SimpleNamespace(table=lambda _name: _FakeQuery()),
        )
        summary = progress_router._fetch_weighin_summary(
            user_id="u1", days=7, target_date=date(2026, 12, 10)
        )
        assert [p["weigh_date"] for p in summary["points"]] == [
            "2026-12-04",
            "2026-12-10",
        ]
        assert summary["points"][0]["rolling_avg_7d"] == 81.0

    def test_activity_summary_streak_not_capped_at_days_window(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        ref = date(2026, 12, 20)
        all_rows = [
            {
                "activity_date": (ref - timedelta(days=i)).isoformat(),
                "steps": 9000,
                "distance_km": 6.5,
                "active_kcal": 360,
                "active_minutes": 45,
                "source": "live_sensor",
            }
            for i in range(19, -1, -1)
        ]

        class _FakeQuery:
            def __init__(self, table: str) -> None:
                self._table = table

            def select(self, *_args: Any) -> "_FakeQuery":
                return self

            def eq(self, *_args: Any) -> "_FakeQuery":
                return self

            def lte(self, *_args: Any) -> "_FakeQuery":
                return self

            def order(self, *_args: Any, **_kwargs: Any) -> "_FakeQuery":
                return self

            def limit(self, *_args: Any) -> "_FakeQuery":
                return self

            def execute(self) -> SimpleNamespace:
                if self._table == "profiles":
                    return SimpleNamespace(
                        data=[{"weight_kg": 75, "height_cm": 175, "daily_step_goal": 8000}]
                    )
                return SimpleNamespace(data=all_rows)

        monkeypatch.setattr(
            activity_router,
            "supabase",
            SimpleNamespace(table=lambda name: _FakeQuery(name)),
        )
        app.dependency_overrides[get_current_user] = lambda: "user-1"
        try:
            client = TestClient(app)
            res = client.get("/api/activity/summary?days=7&target_date=2026-12-20")
            assert res.status_code == 200
            body = res.json()
            assert body["streak_days"] == 20
            assert len(body["history"]) == 7
        finally:
            app.dependency_overrides.pop(get_current_user, None)

    def test_webhook_rejects_query_token_and_preserves_source_and_dry_run(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        upserts: list[dict[str, Any]] = []

        class _FakeQuery:
            def __init__(self, table: str) -> None:
                self._table = table
                self._op = "select"
                self._record: dict[str, Any] = {}

            def select(self, *_args: Any) -> "_FakeQuery":
                return self

            def upsert(self, record: dict[str, Any], **_kwargs: Any) -> "_FakeQuery":
                self._op = "upsert"
                self._record = record
                return self

            def eq(self, *_args: Any) -> "_FakeQuery":
                return self

            def limit(self, *_args: Any) -> "_FakeQuery":
                return self

            def execute(self) -> SimpleNamespace:
                if self._table == "profiles":
                    return SimpleNamespace(
                        data=[{"id": "user-1", "weight_kg": 75, "height_cm": 175}]
                    )
                if self._op == "upsert":
                    upserts.append(self._record)
                    return SimpleNamespace(data=[self._record])
                return SimpleNamespace(
                    data=[
                        {
                            "activity_date": "2026-12-20",
                            "steps": 5000,
                            "distance_km": 3.6,
                            "active_kcal": 214,
                            "active_minutes": 40,
                            "source": "live_sensor",
                        }
                    ]
                )

        monkeypatch.setattr(
            activity_router,
            "supabase",
            SimpleNamespace(table=lambda name: _FakeQuery(name)),
        )
        client = TestClient(app)

        # Query-string token must be rejected
        q_res = client.post(
            "/api/activity/webhook?token=valid-token",
            json={"steps": 100, "source": "apple_health"},
        )
        assert q_res.status_code == 401

        # dry_run must verify without upserting
        dry_res = client.post(
            "/api/activity/webhook",
            headers={"X-Sync-Token": "valid-token"},
            json={
                "steps": 0,
                "source": "apple_health",
                "activity_date": "2026-12-20",
                "dry_run": True,
            },
        )
        assert dry_res.status_code == 200
        assert dry_res.json()["steps"] == 5000
        assert dry_res.json()["source"] == "live_sensor"
        assert upserts == []

        # Non-dry-run with lower steps preserves existing count AND source
        low_res = client.post(
            "/api/activity/webhook",
            headers={"X-Sync-Token": "valid-token"},
            json={
                "steps": 200,
                "source": "apple_health",
                "activity_date": "2026-12-20",
            },
        )
        assert low_res.status_code == 200
        assert low_res.json()["steps"] == 5000
        assert low_res.json()["source"] == "live_sensor"
        assert upserts[-1]["source"] == "live_sensor"


class TestCoachHistoryNormalizationAndRollback:
    def test_generate_coach_reply_normalizes_orphan_turns(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        captured: list[Any] = []

        class _Models:
            def generate_content(
                self, *, model: str, contents: Any, config: Any = None
            ) -> Any:
                captured.append(contents)
                return SimpleNamespace(text="Solid progress.")

        monkeypatch.setattr(
            gemini_ai, "_get_genai_client", lambda: SimpleNamespace(models=_Models())
        )

        # Starts with assistant and ends with orphaned user message
        reply = gemini_ai.generate_coach_reply(
            user_message="How should I train today?",
            context_snapshot={},
            recent_history=[
                {"role": "assistant", "content": "Stray leading model msg"},
                {"role": "user", "content": "Hello"},
                {"role": "assistant", "content": "Hi"},
                {"role": "user", "content": "Orphaned prior user msg"},
            ],
        )
        assert reply == "Solid progress."
        roles = [c.role for c in captured[0]]
        assert roles == ["user", "model", "user"]
        assert captured[0][-1].parts[0].text == "How should I train today?"

    def test_send_coach_chat_rolls_back_user_message_when_assistant_insert_fails(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        deleted_ids: list[str] = []

        class _FakeQuery:
            def __init__(self, table: str) -> None:
                self._table = table
                self._op = "select"
                self._payload: dict[str, Any] = {}
                self._id = ""

            def select(self, *_args: Any) -> "_FakeQuery":
                return self

            def insert(self, payload: dict[str, Any]) -> "_FakeQuery":
                self._op = "insert"
                self._payload = payload
                return self

            def delete(self) -> "_FakeQuery":
                self._op = "delete"
                return self

            def eq(self, col: str, val: Any) -> "_FakeQuery":
                if col == "id":
                    self._id = str(val)
                return self

            def gte(self, *_args: Any) -> "_FakeQuery":
                return self

            def in_(self, *_args: Any) -> "_FakeQuery":
                return self

            def order(self, *_args: Any, **_kwargs: Any) -> "_FakeQuery":
                return self

            def limit(self, *_args: Any) -> "_FakeQuery":
                return self

            def execute(self) -> SimpleNamespace:
                if self._table == "coach_messages":
                    if self._op == "insert":
                        if self._payload.get("role") == "user":
                            return SimpleNamespace(
                                data=[
                                    {
                                        "id": "u-msg-1",
                                        "created_at": "2026-12-20T10:00:00Z",
                                        **self._payload,
                                    }
                                ]
                            )
                        return SimpleNamespace(data=[])
                    if self._op == "delete":
                        deleted_ids.append(self._id)
                        return SimpleNamespace(data=[{"id": self._id}])
                return SimpleNamespace(data=[])

        monkeypatch.setattr(
            coach_router,
            "supabase",
            SimpleNamespace(table=lambda name: _FakeQuery(name)),
        )
        monkeypatch.setattr(
            coach_router, "generate_coach_reply", lambda **_kwargs: "Reply text"
        )
        app.dependency_overrides[get_current_user] = lambda: "user-1"
        try:
            client = TestClient(app)
            res = client.post("/api/coach/chat", json={"message": "Check my macros"})
            assert res.status_code == 500
            assert deleted_ids == ["u-msg-1"]
        finally:
            app.dependency_overrides.pop(get_current_user, None)
