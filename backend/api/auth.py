"""Password hashing, session creation, and request authentication."""

from __future__ import annotations

import hashlib
import os
import secrets
from datetime import datetime, timedelta, timezone

from argon2 import PasswordHasher
from argon2.exceptions import Argon2Error
from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from api.db import get_db
from api.models import AuthSession, User

SESSION_COOKIE_NAME = "ai_studio_session"
SESSION_TTL_DAYS = 7
try:
    SESSION_TTL_DAYS = max(
        1, min(30, int(os.getenv("SESSION_TTL_DAYS", "7").strip() or "7"))
    )
except ValueError:
    SESSION_TTL_DAYS = 7

_password_hasher = PasswordHasher()


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def isoformat(value: datetime) -> str:
    return value.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")


def parse_isoformat(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def hash_password(password: str) -> str:
    return _password_hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _password_hasher.verify(password_hash, password)
    except Argon2Error:
        return False


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _extract_token(request: Request) -> str | None:
    cookie_token = request.cookies.get(SESSION_COOKIE_NAME)
    if cookie_token:
        return cookie_token

    authorization = request.headers.get("authorization", "")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() == "bearer" and token.strip():
        return token.strip()
    return None


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=401,
        detail="Authentication required.",
        headers={"WWW-Authenticate": "Bearer"},
    )


def create_session(db: Session, user: User) -> tuple[str, datetime]:
    """Create a session and return its opaque token and expiry."""
    now = utc_now()
    expires_at = now + timedelta(days=SESSION_TTL_DAYS)
    db.execute(delete(AuthSession).where(AuthSession.expires_at <= isoformat(now)))

    token = secrets.token_urlsafe(32)
    db.add(
        AuthSession(
            token_hash=_hash_token(token),
            user_id=user.id,
            created_at=isoformat(now),
            expires_at=isoformat(expires_at),
        )
    )
    db.commit()
    return token, expires_at


def get_current_user(
    request: Request,
    db: Session = Depends(get_db),
) -> User:
    """Resolve the signed-in user from the session cookie or bearer token."""
    token = _extract_token(request)
    if not token:
        raise _unauthorized()

    session = db.scalar(
        select(AuthSession).where(AuthSession.token_hash == _hash_token(token))
    )
    if session is None:
        raise _unauthorized()

    if parse_isoformat(session.expires_at) <= utc_now():
        db.delete(session)
        db.commit()
        raise _unauthorized()

    user = db.get(User, session.user_id)
    if user is None:
        db.delete(session)
        db.commit()
        raise _unauthorized()
    return user


def delete_current_session(request: Request, db: Session) -> None:
    token = _extract_token(request)
    if not token:
        return
    session = db.scalar(
        select(AuthSession).where(AuthSession.token_hash == _hash_token(token))
    )
    if session is not None:
        db.delete(session)
        db.commit()


def is_secure_request(request: Request) -> bool:
    forwarded_proto = request.headers.get("x-forwarded-proto", "")
    if forwarded_proto:
        return forwarded_proto.split(",")[0].strip().lower() == "https"
    return request.url.scheme == "https"


def set_session_cookie(
    response: Response,
    request: Request,
    token: str,
    expires_at: datetime,
) -> None:
    response.set_cookie(
        key=SESSION_COOKIE_NAME,
        value=token,
        max_age=SESSION_TTL_DAYS * 24 * 60 * 60,
        expires=expires_at,
        path="/",
        httponly=True,
        secure=is_secure_request(request),
        samesite="lax",
    )


def clear_session_cookie(response: Response, request: Request) -> None:
    response.delete_cookie(
        key=SESSION_COOKIE_NAME,
        path="/",
        httponly=True,
        secure=is_secure_request(request),
        samesite="lax",
    )
