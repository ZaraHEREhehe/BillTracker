"""
Authentication endpoints.
  POST /auth/login           — exchange username+password for a JWT
  POST /auth/logout          — invalidate the current token server-side
  GET  /auth/me              — return the current user's profile (incl. role + region)
  POST /auth/change-password — change own password (required on forced-reset accounts)
"""
from datetime import datetime, timezone

import redis as _redis_module
from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from jose import JWTError, jwt
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db
from app.config import settings
from app.core.audit import write_audit
from app.core.security import (
    add_to_denylist,
    create_access_token,
    decode_access_token,
    dummy_verify_timing,
    hash_password,
    verify_password,
)
from app.db.models.system import AdminUser

router = APIRouter(prefix="/auth", tags=["auth"])

_MIN_PASSWORD_LENGTH = 10
_PASSWORD_COMPLEXITY_MSG = (
    f"Password must be at least {_MIN_PASSWORD_LENGTH} characters, "
    "contain at least one digit, and at least one uppercase letter."
)


# ---------------------------------------------------------------------------
# Rate limiting helpers (Redis-backed, fail-open)
# ---------------------------------------------------------------------------

def _redis_client():
    return _redis_module.from_url(settings.REDIS_URL, socket_timeout=1)


def _check_rate_limit(key: str, limit: int, window_seconds: int) -> None:
    """Increment a Redis counter and raise 429 if the limit is exceeded."""
    try:
        r = _redis_client()
        count = r.incr(key)
        if count == 1:
            r.expire(key, window_seconds)
        if count > limit:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many attempts. Please wait before trying again.",
                headers={"Retry-After": str(window_seconds)},
            )
    except HTTPException:
        raise
    except Exception:
        pass  # Redis unavailable — fail open


def _client_ip(request: Request) -> str:
    return (request.client.host if request.client else "unknown")


# ---------------------------------------------------------------------------
# Password validation
# ---------------------------------------------------------------------------

def _validate_password_strength(password: str) -> None:
    if len(password) < _MIN_PASSWORD_LENGTH:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=_PASSWORD_COMPLEXITY_MSG,
        )
    if not any(c.isdigit() for c in password):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=_PASSWORD_COMPLEXITY_MSG,
        )
    if not any(c.isupper() for c in password):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=_PASSWORD_COMPLEXITY_MSG,
        )


# ---------- request / response schemas ----------

class LoginRequest(BaseModel):
    username: str
    password: str


class LoginResponse(BaseModel):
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

@router.post("/login", response_model=LoginResponse)
def login(body: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    ip = _client_ip(request)

    # Rate limit: 10 attempts per IP per 5 minutes (H-03)
    _check_rate_limit(f"rate:login:{ip}", limit=10, window_seconds=300)

    user: AdminUser | None = db.scalar(
        select(AdminUser).where(AdminUser.username == body.username)
    )

    # Timing equalisation: always run Argon2 even when the user doesn't exist (L-03)
    if user is None:
        dummy_verify_timing()
        write_audit(
            db,
            actor_id=None,
            action="USER_LOGIN_FAILED",
            entity_type="admin_user",
            entity_id=body.username,
            after={"reason": "username_not_found"},
            ip_address=ip,
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not verify_password(body.password, user.password_hash):
        write_audit(
            db,
            actor_id=user.user_id,
            action="USER_LOGIN_FAILED",
            entity_type="admin_user",
            entity_id=user.user_id,
            after={"reason": "wrong_password"},
            ip_address=ip,
        )
        db.commit()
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
    write_audit(
        db,
        actor_id=user.user_id,
        action="USER_LOGIN",
        entity_type="admin_user",
        entity_id=user.user_id,
        ip_address=ip,
    )
    db.commit()

    token = create_access_token(user.username)
    response.set_cookie(
        key="access_token",
        value=token,
        httponly=True,
        secure=not settings.DEBUG,
        samesite="lax",
        max_age=settings.ACCESS_TOKEN_MINUTES * 60,
        path="/",
    )
    return LoginResponse(must_change_password=bool(user.must_change_password))


@router.post("/logout")
def logout(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    """
    Invalidate the current session cookie server-side via Redis deny-list.
    Also clears the HttpOnly cookie. Works with or without a valid token —
    always returns 200 so the frontend can redirect to login unconditionally.
    """
    # Read token from cookie first, fall back to Authorization header
    from app.api.deps import _extract_token
    raw_token = _extract_token(request)

    response.delete_cookie(key="access_token", path="/")

    if raw_token:
        try:
            username, jti = decode_access_token(raw_token)
            if jti:
                payload = jwt.get_unverified_claims(raw_token)
                exp = payload.get("exp", 0)
                remaining = max(0, int(exp - datetime.now(timezone.utc).timestamp()))
                if remaining > 0:
                    add_to_denylist(jti, remaining)

            user = db.scalar(select(AdminUser).where(AdminUser.username == username))
            if user:
                write_audit(
                    db,
                    actor_id=user.user_id,
                    action="USER_LOGOUT",
                    entity_type="admin_user",
                    entity_id=user.user_id,
                    ip_address=_client_ip(request),
                )
                db.commit()
        except Exception:
            pass  # Invalid or expired token — still clear cookie and return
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
    """
    if not verify_password(body.current_password, current_admin.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )

    _validate_password_strength(body.new_password)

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