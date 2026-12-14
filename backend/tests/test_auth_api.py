"""Authentication API tests: registration, login, cookies, and sessions."""

from __future__ import annotations

from fastapi.testclient import TestClient
from sqlalchemy import select

import main as backend_main
from api.auth import SESSION_COOKIE_NAME, _hash_token, parse_isoformat, verify_password
from api.db import SessionLocal
from api.models import AuthSession, User
from tests.auth_utils import PASSWORD, unique_email


def _client() -> TestClient:
    return TestClient(backend_main.app)


def _register(client: TestClient, email: str | None = None) -> str:
    address = email or unique_email()
    response = client.post(
        "/auth/register",
        json={"email": address, "password": PASSWORD},
    )
    assert response.status_code == 201, response.text
    return address


def test_register_sets_http_only_session_cookie() -> None:
    client = _client()
    email = _register(client)

    response = client.post(
        "/auth/login", json={"email": email, "password": PASSWORD}
    )
    assert response.status_code == 200, response.text
    cookie = response.headers.get("set-cookie", "")
    assert SESSION_COOKIE_NAME in cookie
    assert "HttpOnly" in cookie
    assert "SameSite=lax" in cookie
    assert "Path=/" in cookie
    assert response.headers["cache-control"] == "no-store"

    me = client.get("/auth/me")
    assert me.status_code == 200, me.text
    assert me.json()["user"]["email"] == email
    assert me.headers["cache-control"] == "no-store"
    assert "password" not in me.text
    assert SESSION_COOKIE_NAME not in me.text


def test_email_is_normalized_and_duplicates_are_rejected() -> None:
    client = _client()
    email = _register(client, "  Mixed.Case@Example.COM ")

    me = client.get("/auth/me")
    assert me.json()["user"]["email"] == "mixed.case@example.com"

    duplicate = client.post(
        "/auth/register",
        json={"email": "MIXED.CASE@example.com", "password": PASSWORD},
    )
    assert duplicate.status_code == 409
    assert "already exists" in duplicate.json()["detail"]


def test_login_rejects_bad_credentials_without_leaking_existence() -> None:
    client = _client()
    email = _register(client)

    wrong_password = _client().post(
        "/auth/login", json={"email": email, "password": "wrong password"}
    )
    unknown_email = _client().post(
        "/auth/login",
        json={"email": unique_email("missing"), "password": PASSWORD},
    )

    assert wrong_password.status_code == 401
    assert unknown_email.status_code == 401
    assert wrong_password.json()["detail"] == unknown_email.json()["detail"]
    assert "wrong password" not in wrong_password.json()["detail"].lower()


def test_logout_invalidates_cookie_and_bearer_token() -> None:
    client = _client()
    _register(client)
    token = client.cookies.get(SESSION_COOKIE_NAME)
    assert token

    logout = client.post("/auth/logout")
    assert logout.status_code == 204
    assert client.get("/auth/me").status_code == 401

    bearer = TestClient(backend_main.app)
    response = bearer.get(
        "/auth/me", headers={"authorization": f"Bearer {token}"}
    )
    assert response.status_code == 401


def test_bearer_token_authenticates_without_cookie() -> None:
    client = _client()
    _register(client)
    token = client.cookies.get(SESSION_COOKIE_NAME)
    assert token

    bearer = TestClient(backend_main.app)
    me = bearer.get("/auth/me", headers={"authorization": f"Bearer {token}"})
    assert me.status_code == 200, me.text

    missing = bearer.get("/auth/me", headers={"authorization": "Bearer nope"})
    assert missing.status_code == 401
    assert missing.headers["www-authenticate"] == "Bearer"


def test_password_is_stored_as_argon2_hash() -> None:
    client = _client()
    email = _register(client)

    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == email))
        assert user is not None
        assert user.password_hash.startswith("$argon2id$")
        assert PASSWORD not in user.password_hash
        assert verify_password(user.password_hash, PASSWORD)
        assert not verify_password(user.password_hash, "not the password")


def test_expired_session_is_rejected_and_deleted() -> None:
    client = _client()
    _register(client)
    token = client.cookies.get(SESSION_COOKIE_NAME)
    assert token
    token_hash = _hash_token(token)

    with SessionLocal() as db:
        session = db.scalar(
            select(AuthSession).where(AuthSession.token_hash == token_hash)
        )
        assert session is not None
        assert parse_isoformat(session.expires_at)
        session.expires_at = "2000-01-01T00:00:00Z"
        db.commit()

    assert client.get("/auth/me").status_code == 401

    with SessionLocal() as db:
        assert (
            db.scalar(
                select(AuthSession).where(AuthSession.token_hash == token_hash)
            )
            is None
        )


def test_secure_cookie_is_set_behind_https_proxy() -> None:
    client = _client()
    response = client.post(
        "/auth/register",
        json={"email": unique_email(), "password": PASSWORD},
        headers={"x-forwarded-proto": "https"},
    )
    assert response.status_code == 201, response.text
    assert "Secure" in response.headers.get("set-cookie", "")


def test_validation_rejects_bad_email_and_password_lengths() -> None:
    client = _client()
    invalid_emails = ["not-an-email", "a@b", "", "  "]
    for email in invalid_emails:
        with_error = client.post(
            "/auth/register", json={"email": email, "password": PASSWORD}
        )
        assert with_error.status_code == 422, email

    short = client.post(
        "/auth/register",
        json={"email": unique_email(), "password": "short"},
    )
    assert short.status_code == 422
    assert "short" not in short.text
    assert [
        error for error in short.json()["detail"] if "input" in error
    ] == []

    long = client.post(
        "/auth/register",
        json={"email": unique_email(), "password": "x" * 129},
    )
    assert long.status_code == 422
    assert "x" * 129 not in long.text

    long_login = client.post(
        "/auth/login",
        json={"email": unique_email(), "password": "x" * 129},
    )
    assert long_login.status_code == 422
    assert "x" * 129 not in long_login.text
