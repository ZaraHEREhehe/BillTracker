"""
Authentication endpoints.
  POST /auth/login   — exchange username+password for a JWT
  POST /auth/logout  — stateless; client discards the token
  GET  /auth/me      — return the current admin's profile
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db
from app.core.security import create_access_token, verify_password
from app.db.models.system import AdminUser

router = APIRouter(prefix="/auth", tags=["auth"])


# ---------- request / response schemas ----------

class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class AdminResponse(BaseModel):
    user_id: int
    username: str
    full_name: str | None
    is_active: bool
    last_login_at: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


# ---------- endpoints ----------

@router.post("/login", response_model=TokenResponse)
def login(body: LoginRequest, db: Session = Depends(get_db)):
    user: AdminUser | None = db.scalar(
        select(AdminUser).where(AdminUser.username == body.username)
    )
    if user is None or not verify_password(body.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is disabled",
        )

    user.last_login_at = datetime.now(timezone.utc)
    db.commit()

    return TokenResponse(access_token=create_access_token(user.username))


@router.post("/logout")
def logout():
    return {"detail": "Logged out"}


@router.get("/me", response_model=AdminResponse)
def me(current_admin: AdminUser = Depends(get_current_admin)):
    return current_admin
