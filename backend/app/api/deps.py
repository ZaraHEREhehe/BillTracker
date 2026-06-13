"""
Shared API dependencies (database session, current authenticated admin).
"""
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.models.system import AdminUser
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
