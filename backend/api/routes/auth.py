"""Account registration, login, logout, and session introspection."""

from __future__ import annotations

import re

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, field_validator
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from api.auth import (
    clear_session_cookie,
    create_session,
    delete_current_session,
    get_current_user,
    hash_password,
    isoformat,
    set_session_cookie,
    utc_now,
    verify_password,
)
from api.db import get_db
from api.models import User

router = APIRouter()

_EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _normalize_email(value: str) -> str:
    email = value.strip().lower()
    if len(email) > 320 or not _EMAIL_PATTERN.match(email):
        raise ValueError("Enter a valid email address.")
    return email


def _validate_password(value: str) -> str:
    if len(value) < 8:
        raise ValueError("Password must be at least 8 characters.")
    if len(value) > 128:
        raise ValueError("Password must be at most 128 characters.")
    return value


class RegisterRequest(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return _normalize_email(value)

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        return _validate_password(value)


class LoginRequest(BaseModel):
    email: str
    password: str

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        return _normalize_email(value)

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: str) -> str:
        if len(value) > 128:
            raise ValueError("Password must be at most 128 characters.")
        return value


class UserOut(BaseModel):
    id: int
    email: str
    created_at: str


class AuthResponse(BaseModel):
    user: UserOut
    expires_at: str


class MeResponse(BaseModel):
    user: UserOut


def _user_out(user: User) -> UserOut:
    return UserOut(id=user.id, email=user.email, created_at=user.created_at)


@router.post("/register", response_model=AuthResponse, status_code=201)
def register(
    payload: RegisterRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthResponse:
    existing = db.scalar(select(User.id).where(User.email == payload.email))
    if existing is not None:
        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists.",
        )

    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        created_at=isoformat(utc_now()),
    )
    db.add(user)
    try:
        db.commit()
        db.refresh(user)
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="An account with this email already exists.",
        ) from exc

    token, expires_at = create_session(db, user)
    set_session_cookie(response, request, token, expires_at)
    response.headers["Cache-Control"] = "no-store"
    return AuthResponse(user=_user_out(user), expires_at=isoformat(expires_at))


@router.post("/login", response_model=AuthResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthResponse:
    user = db.scalar(select(User).where(User.email == payload.email))
    if user is None or not verify_password(user.password_hash, payload.password):
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    token, expires_at = create_session(db, user)
    set_session_cookie(response, request, token, expires_at)
    response.headers["Cache-Control"] = "no-store"
    return AuthResponse(user=_user_out(user), expires_at=isoformat(expires_at))


@router.post("/logout", status_code=204)
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> None:
    delete_current_session(request, db)
    clear_session_cookie(response, request)
    response.headers["Cache-Control"] = "no-store"
    response.status_code = 204


@router.get("/me", response_model=MeResponse)
def me(
    response: Response,
    user: User = Depends(get_current_user),
) -> MeResponse:
    response.headers["Cache-Control"] = "no-store"
    return MeResponse(user=_user_out(user))
