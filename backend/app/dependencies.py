import logging

import httpx
from fastapi import Header, HTTPException, status
from supabase_auth.errors import AuthApiError, AuthRetryableError

from app.db import supabase

logger = logging.getLogger(__name__)


def _is_transient_auth_error(exc: Exception) -> bool:
    """Distinguish transient network/upstream auth outages from invalid credentials."""
    if isinstance(exc, (AuthRetryableError, httpx.HTTPError, TimeoutError, OSError)):
        return True
    if isinstance(exc, AuthApiError):
        code = getattr(exc, "status", None)
        if isinstance(code, int) and (code == 0 or code >= 500 or code == 429):
            return True
    return False


def get_current_user(authorization: str | None = Header(default=None)) -> str:
    """Extract and verify a Supabase Bearer token, returning the authenticated user's UUID."""
    auth_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or missing authentication credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    if not authorization:
        raise auth_error

    parts = authorization.split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        raise auth_error

    token = parts[1].strip()
    if not token:
        raise auth_error

    try:
        response = supabase.auth.get_user(token)
    except Exception as exc:
        if _is_transient_auth_error(exc):
            logger.warning("Transient Supabase auth verification failure: %s", exc)
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication service temporarily unavailable. Please retry.",
            ) from exc
        raise auth_error from exc

    user = getattr(response, "user", None)
    user_id = getattr(user, "id", None) if user is not None else None
    if not user_id:
        raise auth_error

    return str(user_id)
