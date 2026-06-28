"""
Auth helpers: password hashing, JWT creation/verification, and logout deny-list.
"""
import uuid
from datetime import datetime, timedelta, timezone

import redis as _redis_module
from jose import JWTError, jwt
from passlib.context import CryptContext

from app.config import settings

_pwd_context = CryptContext(schemes=["argon2"], deprecated="auto")

# Pre-computed dummy hash used to equalise response time when a username does
# not exist — prevents timing-based username enumeration (L-03).
_DUMMY_HASH: str = _pwd_context.hash("__DUMMY_TIMING_EQUALISER__")

_DENYLIST_PREFIX = "jwt_denylist:"


def hash_password(plain: str) -> str:
    return _pwd_context.hash(plain)


def verify_password(plain: str, hashed: str) -> bool:
    return _pwd_context.verify(plain, hashed)


def dummy_verify_timing() -> None:
    """
    Call when the username is not found to equalise Argon2 response time.
    The result is always False and must be discarded.
    """
    _pwd_context.verify("__DUMMY__", _DUMMY_HASH)


def create_access_token(subject: str) -> str:
    jti = str(uuid.uuid4())
    expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_MINUTES)
    payload = {"sub": subject, "exp": expire, "jti": jti}
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> tuple[str, str | None]:
    """
    Return (username, jti) or raise JWTError.
    The jti is used for deny-list checks on logout.
    """
    payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
    sub: str | None = payload.get("sub")
    if sub is None:
        raise JWTError("Token has no subject")
    return sub, payload.get("jti")


def _redis_client():
    return _redis_module.from_url(settings.REDIS_URL, socket_timeout=1)


def add_to_denylist(jti: str, ttl_seconds: int) -> None:
    """Add a JWT ID to the deny-list with a TTL equal to the token's remaining lifetime."""
    try:
        r = _redis_client()
        r.setex(f"{_DENYLIST_PREFIX}{jti}", max(1, ttl_seconds), "1")
    except Exception:
        pass  # Redis unavailable — fail open; token expires naturally


def is_denylisted(jti: str) -> bool:
    """Return True if the token has been invalidated via logout."""
    try:
        r = _redis_client()
        return bool(r.exists(f"{_DENYLIST_PREFIX}{jti}"))
    except Exception:
        return False  # Redis unavailable — fail open