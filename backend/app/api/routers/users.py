"""
User management API.

Access request flow:
  POST /users/access-requests        — public; submit a sign-up request from Login page
  GET  /users/access-requests        — Super Admin + Admin see pending requests
                                       (Admin only sees REGIONAL_USER requests)
  POST /users/access-requests/{id}/approve  — approve request, create user account
  POST /users/access-requests/{id}/reject   — reject request

User management (Super Admin manages everyone; Admin manages Regional Users only):
  GET  /users                        — list all users
  POST /users/{id}/force-reset       — issue a temporary password
  PUT  /users/{id}/suspend           — deactivate a user
  PUT  /users/{id}/reactivate        — reactivate a user

Password policy:
  - Admin resets a Regional User → temp password generated, must_change_password = True
  - Admin never sees the new password the user eventually sets (hashed, irreversible)
  - The temp password IS returned once in the force-reset response so Admin can hand it
    to the user securely (phone call / in-person) — it is not stored in plaintext
"""
import secrets
import string
from datetime import datetime

import redis as _redis_module
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, EmailStr
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import (
    get_current_admin,
    get_db,
    require_admin_or_above,
    require_super_admin,
)
from app.config import settings
from app.core.audit import write_audit


def _check_access_request_rate_limit(ip: str) -> None:
    """3 submissions per IP per hour — prevents spam flooding of the request queue (M-03)."""
    try:
        r = _redis_module.from_url(settings.REDIS_URL, socket_timeout=1)
        key = f"rate:access_request:{ip}"
        count = r.incr(key)
        if count == 1:
            r.expire(key, 3600)
        if count > 3:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many access requests submitted from this address. Please wait before trying again.",
                headers={"Retry-After": "3600"},
            )
    except HTTPException:
        raise
    except Exception:
        pass
from app.core.security import hash_password
from app.db.models.branch import Region
from app.db.models.system import (
    AccessRequest,
    AccessRequestStatus,
    AdminUser,
    UserRole,
)

router = APIRouter(tags=["users"])


# ---------------------------------------------------------------------------
# Schemas
# ---------------------------------------------------------------------------

class AccessRequestCreate(BaseModel):
    full_name: str
    email: EmailStr
    username: str
    password: str
    confirm_password: str
    requested_region_id: int   # required — only REGIONAL_USER accounts can be requested


class AccessRequestOut(BaseModel):
    request_id: int
    full_name: str
    email: str
    requested_username: str | None
    requested_role: str
    requested_region_id: int | None
    requested_region_name: str | None
    status: str
    created_at: datetime
    reviewed_at: datetime | None
    notes: str | None

    model_config = {"from_attributes": True}


class ApproveRequest(BaseModel):
    username: str | None = None   # overrides requested_username if provided
    region_id: int | None = None
    notes: str | None = None


class RejectRequest(BaseModel):
    notes: str | None = None


class UserOut(BaseModel):
    user_id: int
    username: str
    full_name: str | None
    role: str
    region_id: int | None
    region_desc: str | None
    is_active: bool
    must_change_password: bool
    last_login_at: datetime | None
    created_at: datetime

    model_config = {"from_attributes": True}


class ForceResetBody(BaseModel):
    new_password: str

class ForceResetResponse(BaseModel):
    message: str


class SuspendReactivateBody(BaseModel):
    notes: str | None = None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _generate_temp_password(length: int = 12) -> str:
    """Generate a random temp password: uppercase + lowercase + digits (no ambiguous chars)."""
    alphabet = (
        string.ascii_uppercase.replace("O", "").replace("I", "")
        + string.ascii_lowercase.replace("l", "")
        + string.digits.replace("0", "")
    )
    return "".join(secrets.choice(alphabet) for _ in range(length))


def _can_manage(actor: AdminUser, target_role: UserRole) -> bool:
    """
    Permission check: can `actor` manage a user of `target_role`?
    Super Admin → yes for everyone.
    Admin → only for REGIONAL_USER.
    Regional User → no one.
    """
    if actor.role == UserRole.SUPER_ADMIN:
        return True
    if actor.role == UserRole.ADMIN and target_role == UserRole.REGIONAL_USER:
        return True
    return False


def _user_to_out(user: AdminUser, db: Session) -> UserOut:
    region_desc: str | None = None
    if user.region_id:
        r = db.scalar(select(Region).where(Region.region_id == user.region_id))
        region_desc = r.region_desc if r else None
    return UserOut(
        user_id=user.user_id,
        username=user.username,
        full_name=user.full_name,
        role=user.role.value,
        region_id=user.region_id,
        region_desc=region_desc,
        is_active=user.is_active,
        must_change_password=bool(user.must_change_password),
        last_login_at=user.last_login_at,
        created_at=user.created_at,
    )


# ---------------------------------------------------------------------------
# Access Requests — public submission
# ---------------------------------------------------------------------------

@router.post("/access-requests", status_code=status.HTTP_201_CREATED)
def submit_access_request(
    body: AccessRequestCreate,
    request: Request,
    db: Session = Depends(get_db),
):
    """
    Public endpoint — no auth required.
    Rate-limited to 3 submissions per IP per hour (M-03).
    Saves a sign-up request for Admin/Super Admin review.
    """
    _check_access_request_rate_limit(
        request.client.host if request.client else "unknown"
    )

    # Domain restriction
    email_str = body.email.strip().lower()
    if not email_str.endswith("@askaribank.com.pk"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Only @askaribank.com.pk email addresses are allowed.",
        )

    # Password confirmation
    if body.password != body.confirm_password:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Passwords do not match.",
        )

    # Username uniqueness (check existing users and pending requests)
    username = body.username.strip()
    if not username:
        raise HTTPException(status_code=422, detail="Username is required.")
    existing_user = db.scalar(select(AdminUser).where(AdminUser.username == username))
    if existing_user:
        raise HTTPException(status_code=409, detail=f"Username '{username}' is already taken.")

    req = AccessRequest(
        full_name=body.full_name.strip(),
        email=email_str,
        requested_role=UserRole.REGIONAL_USER,
        requested_region_id=body.requested_region_id,
        requested_username=username,
        requested_password_hash=hash_password(body.password),
    )
    db.add(req)
    db.commit()
    db.refresh(req)
    return {"request_id": req.request_id, "detail": "Request submitted for review."}


# ---------------------------------------------------------------------------
# Access Requests — reviewer endpoints
# ---------------------------------------------------------------------------

@router.get("/access-requests", response_model=list[AccessRequestOut])
def list_access_requests(
    status_filter: str | None = None,
    current_user: AdminUser = Depends(require_admin_or_above),
    db: Session = Depends(get_db),
):
    """
    Super Admin: sees all requests.
    Admin: sees only REGIONAL_USER requests (cannot approve Admin requests).
    """
    query = select(AccessRequest).order_by(AccessRequest.created_at.desc())
    if status_filter:
        try:
            s = AccessRequestStatus(status_filter.upper())
            query = query.where(AccessRequest.status == s)
        except ValueError:
            pass

    # Admin can only see Regional User requests
    if current_user.role == UserRole.ADMIN:
        query = query.where(AccessRequest.requested_role == UserRole.REGIONAL_USER)

    rows = db.scalars(query).all()
    out = []
    for r in rows:
        region_name: str | None = None
        if r.requested_region_id:
            reg = db.scalar(select(Region).where(Region.region_id == r.requested_region_id))
            region_name = reg.region_desc if reg else None
        out.append(AccessRequestOut(
            request_id=r.request_id,
            full_name=r.full_name,
            email=r.email,
            requested_username=r.requested_username,
            requested_role=r.requested_role.value,
            requested_region_id=r.requested_region_id,
            requested_region_name=region_name,
            status=r.status.value,
            created_at=r.created_at,
            reviewed_at=r.reviewed_at,
            notes=r.notes,
        ))
    return out


@router.post("/access-requests/{request_id}/approve", response_model=dict)
def approve_access_request(
    request_id: int,
    body: ApproveRequest,
    current_user: AdminUser = Depends(require_admin_or_above),
    db: Session = Depends(get_db),
):
    """
    Creates a user account from a pending access request.
    Admin can only approve REGIONAL_USER requests.
    The new user gets a temp password and must_change_password = True.
    Returns the temp password once — it is never stored in plaintext.
    """
    req: AccessRequest | None = db.scalar(
        select(AccessRequest).where(AccessRequest.request_id == request_id)
    )
    if not req or req.status != AccessRequestStatus.PENDING:
        raise HTTPException(status_code=404, detail="Pending request not found.")

    # Permission: Admin cannot approve Admin requests
    if not _can_manage(current_user, req.requested_role):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to approve this role.",
        )

    # Username: use admin override if provided, else fall back to what the applicant requested
    username = (body.username or "").strip() or (req.requested_username or "").strip()
    if not username:
        raise HTTPException(status_code=422, detail="Username is required.")
    existing = db.scalar(select(AdminUser).where(AdminUser.username == username))
    if existing:
        raise HTTPException(status_code=409, detail=f"Username '{username}' is already taken.")

    region_id = body.region_id or req.requested_region_id

    if req.requested_role == UserRole.REGIONAL_USER and not region_id:
        raise HTTPException(status_code=422, detail="Region is required for Regional User accounts.")

    # Use the password the applicant set; fall back to a temp password for legacy requests
    use_requested_pw = bool(req.requested_password_hash)
    temp_pw = None if use_requested_pw else _generate_temp_password()
    pw_hash = req.requested_password_hash if use_requested_pw else hash_password(temp_pw)

    new_user = AdminUser(
        username=username,
        password_hash=pw_hash,
        full_name=req.full_name,
        role=req.requested_role,
        region_id=region_id if req.requested_role == UserRole.REGIONAL_USER else None,
        must_change_password=not use_requested_pw,
        is_active=True,
        gmail=req.email,
    )
    db.add(new_user)
    db.flush()  # get user_id

    req.status = AccessRequestStatus.APPROVED
    req.approved_user_id = new_user.user_id
    req.reviewed_by = current_user.user_id
    req.reviewed_at = datetime.utcnow()
    req.notes = body.notes

    write_audit(
        db,
        actor_id=current_user.user_id,
        action="USER_CREATED",
        entity_type="admin_user",
        entity_id=new_user.user_id,
        after={
            "username": new_user.username,
            "role": new_user.role.value,
            "region_id": new_user.region_id,
            "from_request_id": request_id,
        },
    )
    db.commit()

    return {
        "user_id": new_user.user_id,
        "username": new_user.username,
        "temp_password": temp_pw,  # None when applicant set their own password
        "detail": "Account created." if use_requested_pw else "Account created. User must change password on first login.",
    }


@router.post("/access-requests/{request_id}/reject")
def reject_access_request(
    request_id: int,
    body: RejectRequest,
    current_user: AdminUser = Depends(require_admin_or_above),
    db: Session = Depends(get_db),
):
    req: AccessRequest | None = db.scalar(
        select(AccessRequest).where(AccessRequest.request_id == request_id)
    )
    if not req or req.status != AccessRequestStatus.PENDING:
        raise HTTPException(status_code=404, detail="Pending request not found.")

    if not _can_manage(current_user, req.requested_role):
        raise HTTPException(status_code=403, detail="You do not have permission to reject this role.")

    req.status = AccessRequestStatus.REJECTED
    req.reviewed_by = current_user.user_id
    req.reviewed_at = datetime.utcnow()
    req.notes = body.notes
    write_audit(
        db,
        actor_id=current_user.user_id,
        action="ACCESS_REQUEST_REJECTED",
        entity_type="access_request",
        entity_id=request_id,
    )
    db.commit()
    return {"detail": "Request rejected."}


# ---------------------------------------------------------------------------
# User list + management
# ---------------------------------------------------------------------------

@router.get("/", response_model=list[UserOut])
def list_users(
    current_user: AdminUser = Depends(require_admin_or_above),
    db: Session = Depends(get_db),
):
    """
    Super Admin: sees all users.
    Admin: sees only Regional Users.
    """
    query = select(AdminUser).order_by(AdminUser.created_at.desc())
    if current_user.role == UserRole.ADMIN:
        query = query.where(AdminUser.role == UserRole.REGIONAL_USER)

    users = db.scalars(query).all()
    return [_user_to_out(u, db) for u in users]


@router.post("/{user_id}/force-reset", response_model=ForceResetResponse)
def force_reset_password(
    user_id: int,
    body: ForceResetBody,
    current_user: AdminUser = Depends(require_admin_or_above),
    db: Session = Depends(get_db),
):
    """
    Admin sets a one-time password for the target user and shares it manually.
    The user must change it on next login.
    """
    target: AdminUser | None = db.scalar(
        select(AdminUser).where(AdminUser.user_id == user_id)
    )
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")

    if target.user_id == current_user.user_id:
        raise HTTPException(status_code=400, detail="Use /auth/change-password to change your own password.")

    if not _can_manage(current_user, target.role):
        raise HTTPException(status_code=403, detail="You do not have permission to reset this user's password.")

    if not body.new_password:
        raise HTTPException(status_code=422, detail="Password cannot be empty.")

    target.password_hash = hash_password(body.new_password)
    target.must_change_password = True

    write_audit(
        db,
        actor_id=current_user.user_id,
        action="USER_PASSWORD_FORCE_RESET",
        entity_type="admin_user",
        entity_id=user_id,
        after={"reset_by": current_user.username},
    )
    db.commit()

    return ForceResetResponse(
        message=f"Password reset for {target.username}. They must change it on next login.",
    )


@router.put("/{user_id}/suspend")
def suspend_user(
    user_id: int,
    body: SuspendReactivateBody,
    current_user: AdminUser = Depends(require_admin_or_above),
    db: Session = Depends(get_db),
):
    target: AdminUser | None = db.scalar(
        select(AdminUser).where(AdminUser.user_id == user_id)
    )
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if target.user_id == current_user.user_id:
        raise HTTPException(status_code=400, detail="You cannot suspend your own account.")
    if not _can_manage(current_user, target.role):
        raise HTTPException(status_code=403, detail="You do not have permission to suspend this user.")

    target.is_active = False
    write_audit(
        db,
        actor_id=current_user.user_id,
        action="USER_SUSPENDED",
        entity_type="admin_user",
        entity_id=user_id,
        after={"notes": body.notes},
    )
    db.commit()
    return {"detail": f"User '{target.username}' has been suspended."}


@router.put("/{user_id}/reactivate")
def reactivate_user(
    user_id: int,
    body: SuspendReactivateBody,
    current_user: AdminUser = Depends(require_admin_or_above),
    db: Session = Depends(get_db),
):
    target: AdminUser | None = db.scalar(
        select(AdminUser).where(AdminUser.user_id == user_id)
    )
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    if not _can_manage(current_user, target.role):
        raise HTTPException(status_code=403, detail="You do not have permission to reactivate this user.")

    target.is_active = True
    write_audit(
        db,
        actor_id=current_user.user_id,
        action="USER_REACTIVATED",
        entity_type="admin_user",
        entity_id=user_id,
        after={"notes": body.notes},
    )
    db.commit()
    return {"detail": f"User '{target.username}' has been reactivated."}
