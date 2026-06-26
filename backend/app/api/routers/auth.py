"""
Authentication endpoints.
  POST /auth/login           — exchange username+password for a JWT
  POST /auth/logout          — stateless; client discards the token
  GET  /auth/me              — return the current user's profile (incl. role + region)
  POST /auth/change-password — change own password (required on forced-reset accounts)
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db
from app.core.audit import write_audit
from app.core.security import create_access_token, hash_password, verify_password
from app.db.models.system import AdminUser

router = APIRouter(prefix="/auth", tags=["auth"])


# ---------- request / response schemas ----------

class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    must_change_password: bool = False


class AdminResponse(BaseModel):
    user_id: int
    username: str
    full_name: str | None
    role: str
    region_id: int | None
    must_change_password: bool
    is_active: bool
    last_login_at: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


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

    return TokenResponse(
        access_token=create_access_token(user.username),
        must_change_password=bool(user.must_change_password),
    )


@router.post("/logout")
def logout():
    return {"detail": "Logged out"}


@router.get("/me", response_model=AdminResponse)
def me(current_admin: AdminUser = Depends(get_current_admin)):
    return current_admin


@router.post("/change-password")
def change_password(
    body: ChangePasswordRequest,
    current_admin: AdminUser = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    """
    Change the calling user's own password.
    Required when must_change_password is True (forced reset).
    The new password must be at least 8 characters.
    """
    if not verify_password(body.current_password, current_admin.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )
    if len(body.new_password) < 8:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="New password must be at least 8 characters.",
        )
    if body.current_password == body.new_password:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="New password must be different from the current password.",
        )

    current_admin.password_hash = hash_password(body.new_password)
    current_admin.must_change_password = False

    write_audit(
        db,
        actor_id=current_admin.user_id,
        action="USER_PASSWORD_CHANGED",
        entity_type="admin_user",
        entity_id=current_admin.user_id,
    )
    db.commit()
    return {"detail": "Password changed successfully."}
