"""Small helpers for API tests that need an authenticated client."""

from __future__ import annotations

import uuid

from fastapi.testclient import TestClient

PASSWORD = "correct horse battery staple"


def unique_email(prefix: str = "user") -> str:
    return f"{prefix}-{uuid.uuid4().hex}@example.com"


def register(
    client: TestClient,
    *,
    email: str | None = None,
    password: str = PASSWORD,
) -> dict:
    address = email or unique_email()
    response = client.post(
        "/auth/register",
        json={"email": address, "password": password},
    )
    assert response.status_code == 201, response.text
    payload = response.json()
    payload["email"] = address
    payload["password"] = password
    return payload
