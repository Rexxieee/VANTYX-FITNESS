from collections.abc import Callable
from functools import lru_cache
from typing import Any

from supabase import Client, create_client

from app.config import settings


@lru_cache
def get_supabase_client() -> Client:
    return create_client(settings.SUPABASE_URL, settings.SUPABASE_SERVICE_ROLE_KEY)


supabase: Client = get_supabase_client()


def fetch_all_rows(
    build_query: Callable[[], Any],
    page_size: int = 1000,
) -> list[dict[str, Any]]:
    """Paginate a PostgREST select query past Supabase's default 1,000-row cap."""
    rows: list[dict[str, Any]] = []
    offset = 0
    while True:
        query = build_query()
        if not hasattr(query, "range"):
            res = query.execute()
            return list(res.data or [])
        res = query.range(offset, offset + page_size - 1).execute()
        batch = list(res.data or [])
        rows.extend(batch)
        if len(batch) < page_size:
            break
        offset += page_size
    return rows
