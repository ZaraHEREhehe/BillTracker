"""
Alerts API.

GET  /alerts/              — paginated, filterable alert list
GET  /alerts/unread-count  — count of OPEN (unread) alerts for the dashboard badge
PUT  /alerts/{id}/acknowledge — mark OPEN → ACKNOWLEDGED (seen, not yet resolved)
PUT  /alerts/{id}/resolve     — mark OPEN|ACKNOWLEDGED → RESOLVED (human confirmed)

"Unread" is defined as status=OPEN.  ACKNOWLEDGED means the user has seen the alert
but not yet acted on it.  RESOLVED means the issue has been handled (either by the
system automatically or by a human via this endpoint).
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db, get_region_scope
from app.core.audit import write_audit
from app.db.models.alert import Alert, AlertSeverity, AlertStatus, AlertType
from app.db.models.branch import Area, Branch, Region
from app.db.models.system import AdminUser
from app.db.models.utility import UtilityAccount

router = APIRouter(tags=["alerts"])


# ---------------------------------------------------------------------------
# Response schemas
# ---------------------------------------------------------------------------

class AlertOut(BaseModel):
    alert_id:        int
    alert_type:      str
    severity:        str
    status:          str
    message:         str
    branch_id:       int | None
    branch_name:     str | None
    account_id:      int | None
    consumer_no:     str | None
    entity_type:     str | None
    entity_id:       str | None
    created_at:      datetime
    acknowledged_at: datetime | None
    resolved_at:     datetime | None
    resolved_by:     int | None
    resolved_by_name: str | None


class AlertsPage(BaseModel):
    items: list[AlertOut]
    total: int


class UnreadCountOut(BaseModel):
    count: int


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _get_alert_or_404(db: Session, alert_id: int) -> Alert:
    alert = db.get(Alert, alert_id)
    if alert is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail=f"Alert {alert_id} not found")
    return alert


# Severity ordering for default sort: CRITICAL=1, WARNING=2, INFO=3
_SEVERITY_ORDER = case(
    (Alert.severity == AlertSeverity.CRITICAL, 1),
    (Alert.severity == AlertSeverity.WARNING,  2),
    else_=3,
)


def _build_alert_out(alert: Alert, branch: Branch | None,
                     acct: UtilityAccount | None, resolver: AdminUser | None) -> AlertOut:
    return AlertOut(
        alert_id         = alert.alert_id,
        alert_type       = alert.alert_type.value,
        severity         = alert.severity.value,
        status           = alert.status.value,
        message          = alert.message,
        branch_id        = alert.branch_id,
        branch_name      = branch.branch_name if branch else None,
        account_id       = alert.account_id,
        consumer_no      = acct.consumer_no if acct else None,
        entity_type      = alert.entity_type,
        entity_id        = alert.entity_id,
        created_at       = alert.created_at,
        acknowledged_at  = alert.acknowledged_at,
        resolved_at      = alert.resolved_at,
        resolved_by      = alert.resolved_by,
        resolved_by_name = (resolver.full_name or resolver.username) if resolver else None,
    )


def _fetch_enriched(db: Session, alert: Alert) -> AlertOut:
    """Re-fetch one alert with its branch/account/resolver for a single-row response."""
    branch   = db.get(Branch, alert.branch_id)   if alert.branch_id   else None
    acct     = db.get(UtilityAccount, alert.account_id) if alert.account_id else None
    resolver = db.get(AdminUser, alert.resolved_by) if alert.resolved_by else None
    return _build_alert_out(alert, branch, acct, resolver)


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("/unread-count", response_model=UnreadCountOut)
def get_unread_count(
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> UnreadCountOut:
    """
    Count of OPEN alerts — used for the Dashboard bell-icon badge.

    "Unread" = status OPEN (not yet acknowledged by any user).
    ACKNOWLEDGED alerts have been seen; they do not count toward the badge.
    Regional Users only see alerts for their own region.
    """
    stmt = (
        select(func.count(Alert.alert_id))
        .where(Alert.status == AlertStatus.OPEN)
        .where(Alert.alert_type != AlertType.SCRAPE_FAILURE)
    )
    if _region_scope is not None:
        stmt = (
            stmt
            .outerjoin(Branch, Alert.branch_id == Branch.branch_id)
            .outerjoin(Area,   Branch.area_id  == Area.area_id)
            .where(Area.region_id == _region_scope)
        )
    count = db.scalar(stmt) or 0
    return UnreadCountOut(count=count)


@router.get("/", response_model=AlertsPage)
def list_alerts(
    alert_type:   AlertType | None   = Query(default=None),
    severity:     AlertSeverity | None = Query(default=None),
    alert_status: AlertStatus | None  = Query(default=None, alias="status"),
    entity_type:  str | None          = Query(default=None),
    created_from: datetime | None     = Query(default=None),
    created_to:   datetime | None     = Query(default=None),
    limit:        int                 = Query(default=50, ge=1, le=200),
    offset:       int                 = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> AlertsPage:
    """
    Paginated, filterable alert list.

    Default sort: severity (CRITICAL first), then newest first.
    Filters combine with AND logic.
    """
    needs_region_join = _region_scope is not None

    def _apply_joins(q):
        q = (
            q
            .outerjoin(Branch,         Alert.branch_id   == Branch.branch_id)
            .outerjoin(UtilityAccount, Alert.account_id  == UtilityAccount.account_id)
            .outerjoin(AdminUser,      Alert.resolved_by == AdminUser.user_id)
        )
        if needs_region_join:
            q = (
                q
                .outerjoin(Area,   Branch.area_id   == Area.area_id)
                .outerjoin(Region, Area.region_id   == Region.region_id)
            )
        return q

    where = [Alert.alert_type != AlertType.SCRAPE_FAILURE]
    if _region_scope is not None:
        where.append(Region.region_id == _region_scope)
    if alert_type   is not None: where.append(Alert.alert_type == alert_type)
    if severity      is not None: where.append(Alert.severity   == severity)
    if alert_status  is not None: where.append(Alert.status     == alert_status)
    if entity_type   is not None: where.append(Alert.entity_type == entity_type)
    if created_from  is not None: where.append(Alert.created_at >= created_from)
    if created_to    is not None: where.append(Alert.created_at <= created_to)

    count_q = _apply_joins(select(func.count(Alert.alert_id)))
    for w in where:
        count_q = count_q.where(w)
    total: int = db.scalar(count_q) or 0

    items_q = _apply_joins(
        select(Alert, Branch, UtilityAccount, AdminUser)
    )
    for w in where:
        items_q = items_q.where(w)
    items_q = items_q.order_by(_SEVERITY_ORDER, Alert.created_at.desc()).limit(limit).offset(offset)

    rows = db.execute(items_q).all()
    items = [_build_alert_out(a, br, acct, resolver) for a, br, acct, resolver in rows]

    return AlertsPage(items=items, total=total)


@router.put("/{alert_id}/acknowledge", response_model=AlertOut)
def acknowledge_alert(
    alert_id: int,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> AlertOut:
    """
    Move an OPEN alert to ACKNOWLEDGED (user has seen it; issue not yet resolved).

    Returns 409 if already ACKNOWLEDGED or RESOLVED.
    Regional Users can only acknowledge alerts for their own region (H-09).
    Writes an audit log entry.
    """
    alert = _get_alert_or_404(db, alert_id)

    # Region scope enforcement: prevent Regional Users from mutating alerts
    # in regions they do not belong to (state IDOR protection).
    if _region_scope is not None and alert.branch_id is not None:
        branch = db.get(Branch, alert.branch_id)
        area = db.get(Area, branch.area_id) if branch else None
        if area is None or area.region_id != _region_scope:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                                detail=f"Alert {alert_id} not found")

    if alert.status != AlertStatus.OPEN:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Alert is already {alert.status.value} — cannot acknowledge",
        )

    alert.status          = AlertStatus.ACKNOWLEDGED
    alert.acknowledged_at = _now()

    write_audit(
        db,
        actor_id    = admin.user_id,
        action      = "ALERT_ACKNOWLEDGE",
        entity_type = "alert",
        entity_id   = alert_id,
        before      = {"status": "OPEN"},
        after       = {"status": "ACKNOWLEDGED"},
    )
    db.commit()
    db.refresh(alert)
    return _fetch_enriched(db, alert)


@router.put("/{alert_id}/resolve", response_model=AlertOut)
def resolve_alert(
    alert_id: int,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> AlertOut:
    """
    Manually resolve an alert (human confirmed the issue is handled).

    Accepts OPEN or ACKNOWLEDGED → RESOLVED.
    Returns 409 if already RESOLVED.
    Regional Users can only resolve alerts for their own region (H-09).
    Writes an audit log entry.  resolved_by is set to the calling admin's user_id,
    distinguishing this human-resolve from a system auto-resolve (resolved_by=NULL).
    """
    alert = _get_alert_or_404(db, alert_id)

    if _region_scope is not None and alert.branch_id is not None:
        branch = db.get(Branch, alert.branch_id)
        area = db.get(Area, branch.area_id) if branch else None
        if area is None or area.region_id != _region_scope:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                                detail=f"Alert {alert_id} not found")

    if alert.status == AlertStatus.RESOLVED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Alert is already RESOLVED",
        )

    before_status        = alert.status.value
    alert.status         = AlertStatus.RESOLVED
    alert.resolved_at    = _now()
    alert.resolved_by    = admin.user_id

    write_audit(
        db,
        actor_id    = admin.user_id,
        action      = "ALERT_RESOLVE",
        entity_type = "alert",
        entity_id   = alert_id,
        before      = {"status": before_status},
        after       = {"status": "RESOLVED", "resolved_by": admin.user_id},
    )
    db.commit()
    db.refresh(alert)
    return _fetch_enriched(db, alert)
