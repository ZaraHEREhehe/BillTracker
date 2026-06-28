"""
Single place that writes audit_log rows.
Call write_audit() inside the same DB transaction as the change itself;
the caller is responsible for committing.
"""
from sqlalchemy.orm import Session

from app.db.models.audit import AuditLog


def write_audit(
    db: Session,
    *,
    actor_id: int | None,
    action: str,
    entity_type: str,
    entity_id: int | str,
    before: dict | None = None,
    after: dict | None = None,
    ip_address: str | None = None,
) -> None:
    """
    Add one row to audit_log inside the current session.

    actor_id    — the admin user who performed the action (None for system/anonymous actions)
    action      — short uppercase label, e.g. "BRANCH_UPDATE"
    entity_type — table / domain name, e.g. "branch"
    entity_id   — primary key of the affected row (stored as string)
    before      — dict snapshot of the row BEFORE the change
    after       — dict snapshot of the row AFTER the change
    ip_address  — client IP address (passed from request.client.host)
    """
    entry = AuditLog(
        actor_id=actor_id,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id),
        before_json=before,
        after_json=after,
        ip_address=ip_address,
    )
    db.add(entry)