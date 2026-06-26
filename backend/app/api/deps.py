"""
Shared API dependencies (database session, current authenticated admin,
and role-based permission guards).

Permission matrix (from User Rights Document):
  SUPER_ADMIN   — full access to everything
  ADMIN         — full data access, no audit logs, no system config, no branch/account edits
  REGIONAL_USER — own region only, no user management, no scraping controls
"""
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.models.system import AdminUser, UserRole
from app.db.session import get_db  # re-exported for convenience  # noqa: F401

_bearer = HTTPBearer()


def get_current_admin(
    credentials: HTTPAuthorizationCredentials = Depends(_bearer),
    db: Session = Depends(get_db),
) -> AdminUser:
    """Validate the Bearer token and return the matching AdminUser."""
    credentials_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        username = decode_access_token(credentials.credentials)
    except JWTError:
        raise credentials_error

    user: AdminUser | None = db.scalar(
        select(AdminUser).where(AdminUser.username == username)
    )
    if user is None or not user.is_active:
        raise credentials_error
    return user


# ---------------------------------------------------------------------------
# Role guards — use as FastAPI dependencies
# ---------------------------------------------------------------------------

def require_super_admin(
    current_user: AdminUser = Depends(get_current_admin),
) -> AdminUser:
    """Only SUPER_ADMIN can call this endpoint."""
    if current_user.role != UserRole.SUPER_ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super Admin access required.",
        )
    return current_user


def require_admin_or_above(
    current_user: AdminUser = Depends(get_current_admin),
) -> AdminUser:
    """SUPER_ADMIN or ADMIN can call this endpoint. REGIONAL_USER cannot."""
    if current_user.role == UserRole.REGIONAL_USER:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin access required.",
        )
    return current_user


# ---------------------------------------------------------------------------
# Region scope helper
# ---------------------------------------------------------------------------

def get_region_scope(current_user: AdminUser = Depends(get_current_admin)) -> int | None:
    """
    Returns the region_id to enforce on queries, or None if the user can see all regions.
    Regional Users are locked to their assigned region.
    """
    if current_user.role == UserRole.REGIONAL_USER:
        if current_user.region_id is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Your account has no region assigned. Contact an administrator.",
            )
        return current_user.region_id
    return None
