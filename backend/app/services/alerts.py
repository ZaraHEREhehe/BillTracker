"""
Alert service helpers shared by the detection task, the API router, and the
scraping / bills flows that trigger auto-resolve.

Two public functions:
  upsert_alert  — dedup-aware create-or-update for OPEN alerts.
  auto_resolve  — system-resolve all matching OPEN/ACKNOWLEDGED alerts.
"""
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models.alert import Alert, AlertSeverity, AlertStatus, AlertType


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def upsert_alert(
    db: Session,
    *,
    alert_type: AlertType,
    severity: AlertSeverity,
    message: str,
    entity_type: str,
    entity_id: str | int,
    account_id: int | None = None,
    branch_id: int | None = None,
) -> tuple["Alert", bool]:
    """
    Dedup-aware alert creation.

    Checks for an existing OPEN alert with the same (alert_type, entity_type,
    entity_id) triple — the three fields that uniquely identify one alert
    condition on one entity.

    If found  → updates message/severity in-place and bumps created_at so it
                 resurfaces at the top of recency-sorted lists.  Returns (alert, False).
    If absent → creates a new OPEN alert row.  Returns (alert, True).

    The caller is responsible for calling db.commit().
    """
    entity_id_str = str(entity_id)
    # alert.message is VARCHAR(500) — detectors that embed free-text (e.g. scrape
    # error output) can exceed that, which would otherwise fail the whole batch.
    if len(message) > 500:
        message = message[:497] + "..."

    existing: Alert | None = db.scalar(
        select(Alert).where(
            Alert.alert_type == alert_type,
            Alert.entity_type == entity_type,
            Alert.entity_id  == entity_id_str,
            Alert.status     == AlertStatus.OPEN,
        )
    )

    if existing is not None:
        # Refresh in-place: new message/severity may have changed (e.g. overdue
        # bill went from <15 days WARNING to 15+ days CRITICAL overnight).
        existing.message    = message
        existing.severity   = severity
        existing.created_at = _now()
        return existing, False

    alert = Alert(
        alert_type  = alert_type,
        severity    = severity,
        message     = message,
        entity_type = entity_type,
        entity_id   = entity_id_str,
        account_id  = account_id,
        branch_id   = branch_id,
        status      = AlertStatus.OPEN,
        created_at  = _now(),
    )
    db.add(alert)
    return alert, True


def auto_resolve(
    db: Session,
    *,
    alert_type: AlertType,
    entity_type: str,
    entity_id: str | int,
    resolved_by: int | None = None,
) -> int:
    """
    System-resolve all OPEN or ACKNOWLEDGED alerts for a given condition.

    Called when the underlying problem clears automatically — NOT by a human
    clicking "Resolve" in the UI:
      • Bill marked PAID        → resolve OVERDUE_BILL for that bill_id.
      • Scrape succeeds         → resolve SCRAPE_FAILURE + MISSING_BILL for that job_id.

    resolved_by=None means system-resolved (no human actor; sets resolved_by
    column to NULL in the DB, distinguishing it from a human resolve).

    Returns the number of alerts that were resolved.
    The caller is responsible for calling db.commit().
    """
    entity_id_str = str(entity_id)
    now = _now()

    alerts = db.scalars(
        select(Alert).where(
            Alert.alert_type == alert_type,
            Alert.entity_type == entity_type,
            Alert.entity_id  == entity_id_str,
            Alert.status.in_([AlertStatus.OPEN, AlertStatus.ACKNOWLEDGED]),
        )
    ).all()

    for alert in alerts:
        alert.status      = AlertStatus.RESOLVED
        alert.resolved_at = now
        alert.resolved_by = resolved_by  # NULL = system, int = human admin

    return len(alerts)
