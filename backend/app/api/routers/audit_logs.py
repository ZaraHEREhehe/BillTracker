"""
Audit Logs API — read-only browse of the audit_log table.

NOTE (SUPER ADMIN ONLY):
This endpoint is intended for Super Admin users only. Role-based access control
(RBAC) is not yet enforced in the auth middleware — when RBAC is added, this
router must be guarded by a `require_super_admin` dependency so that Admin and
Regional User roles cannot read the audit trail. For now, any authenticated
admin can call it, but the frontend restricts this page in the nav once role
gating is implemented.
"""
from datetime import datetime

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db
from app.db.models.audit import AuditLog
from app.db.models.system import AdminUser

router = APIRouter(tags=["audit_logs"])


# ─── Schemas ───────────────────────────────────────────────────────────────────

class AuditLogEntry(BaseModel):
    audit_id: int
    actor_id: int | None
    actor_name: str          # full_name → username → "User #N" → "System"
    action: str
    entity_type: str
    entity_id: str
    before_json: dict | None
    after_json: dict | None
    ip_address: str | None
    created_at: datetime


class AuditLogsPage(BaseModel):
    items: list[AuditLogEntry]
    total: int


class ActorOption(BaseModel):
    user_id: int
    display_name: str


class DistinctValues(BaseModel):
    entity_types: list[str]
    actions: list[str]


# ─── Helpers ───────────────────────────────────────────────────────────────────

def _actor_name(actor_id: int | None, full_name: str | None, username: str | None) -> str:
    if actor_id is None:
        return "System"
    return full_name or username or f"User #{actor_id}"


# ─── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/distinct-values", response_model=DistinctValues)
def distinct_values(
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> DistinctValues:
    """Distinct entity_type and action values for populating filter dropdowns."""
    entity_types = [
        r[0] for r in db.execute(
            select(AuditLog.entity_type).distinct().order_by(AuditLog.entity_type)
        ).all()
    ]
    actions = [
        r[0] for r in db.execute(
            select(AuditLog.action).distinct().order_by(AuditLog.action)
        ).all()
    ]
    return DistinctValues(entity_types=entity_types, actions=actions)


@router.get("/actors", response_model=list[ActorOption])
def list_actors(
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> list[ActorOption]:
    """Admin users who have at least one audit log entry — for the Actor filter."""
    rows = db.execute(
        select(AdminUser.user_id, AdminUser.full_name, AdminUser.username)
        .join(AuditLog, AuditLog.actor_id == AdminUser.user_id)
        .group_by(AdminUser.user_id)
        .order_by(AdminUser.full_name, AdminUser.username)
    ).all()

    return [
        ActorOption(
            user_id=r.user_id,
            display_name=r.full_name or r.username,
        )
        for r in rows
    ]


@router.get("/", response_model=AuditLogsPage)
def list_audit_logs(
    entity_type: str | None      = Query(default=None),
    action:      str | None      = Query(default=None),
    actor_id:    int | None      = Query(default=None),
    entity_id:   str | None      = Query(default=None),
    date_from:   datetime | None = Query(default=None),
    date_to:     datetime | None = Query(default=None),
    search:      str | None      = Query(default=None, description="Matches entity_id or action"),
    limit:       int             = Query(default=50, ge=1, le=200),
    offset:      int             = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> AuditLogsPage:
    """
    Return paginated audit log entries, newest first.

    Outer-joins admin_user so NULL actor_id (system actions) are still included.
    All filters combine with AND logic.
    """
    where: list = []
    if entity_type:
        where.append(AuditLog.entity_type == entity_type)
    if action:
        where.append(AuditLog.action == action)
    if actor_id is not None:
        where.append(AuditLog.actor_id == actor_id)
    if entity_id is not None:
        where.append(AuditLog.entity_id == str(entity_id))
    if date_from:
        where.append(AuditLog.created_at >= date_from)
    if date_to:
        where.append(AuditLog.created_at <= date_to)
    if search:
        term = f"%{search}%"
        where.append(or_(
            AuditLog.entity_id.ilike(term),
            AuditLog.action.ilike(term),
        ))

    def _apply(q):
        for clause in where:
            q = q.where(clause)
        return q

    # Separate count query shares the same WHERE clauses but skips ORDER BY / LIMIT.
    total = db.execute(
        _apply(
            select(func.count(AuditLog.audit_id))
            .outerjoin(AdminUser, AuditLog.actor_id == AdminUser.user_id)
        )
    ).scalar() or 0

    rows = db.execute(
        _apply(
            select(
                AuditLog,
                AdminUser.full_name.label("actor_full_name"),
                AdminUser.username.label("actor_username"),
            )
            .outerjoin(AdminUser, AuditLog.actor_id == AdminUser.user_id)
        )
        .order_by(AuditLog.created_at.desc())
        .offset(offset)
        .limit(limit)
    ).all()

    items = []
    for row in rows:
        log = row.AuditLog
        items.append(AuditLogEntry(
            audit_id=log.audit_id,
            actor_id=log.actor_id,
            actor_name=_actor_name(log.actor_id, row.actor_full_name, row.actor_username),
            action=log.action,
            entity_type=log.entity_type,
            entity_id=log.entity_id,
            before_json=log.before_json,
            after_json=log.after_json,
            ip_address=log.ip_address,
            created_at=log.created_at,
        ))

    return AuditLogsPage(items=items, total=total)
