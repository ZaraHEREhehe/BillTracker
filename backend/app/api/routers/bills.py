"""
Bills API.

IMPORTANT: The bill table is immutable. No endpoint here ever UPDATEs or
DELETEs a bill row. Status changes live exclusively in bill_status_history.

All endpoints require a valid JWT (Bearer token).
"""
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db, get_region_scope
from app.core.audit import write_audit
from app.db.models.alert import AlertType
from app.db.models.bill import Bill, BillStatus, BillStatusHistory
from app.services.alerts import auto_resolve
from app.db.models.branch import Area, Branch, Region
from app.db.models.system import AdminUser
from app.db.models.utility import UtilityAccount, UtilityProvider, UtilityType

router = APIRouter(tags=["bills"])


# ---------------------------------------------------------------------------
# Response / request schemas
# ---------------------------------------------------------------------------

class BillSummary(BaseModel):
    """Bill info returned by the list endpoint."""
    bill_id: int
    account_id: int
    branch_id: int
    branch_code: str
    branch_name: str
    consumer_no: str
    provider_id: int
    provider_name: str
    utility_type: str
    billing_year: int
    billing_month: int
    due_date: date
    amount_payable: Decimal
    units_consumed: Decimal | None
    gst_amount: Decimal | None
    income_tax_amount: Decimal | None
    tax_amount: Decimal | None
    arrears: Decimal | None
    current_expense: Decimal | None
    current_status: str | None
    retrieved_at: datetime


class BillsPage(BaseModel):
    """Paginated bills response."""
    items: list[BillSummary]
    total: int


class BillDetail(BaseModel):
    """Full bill info including account, branch, provider, and current status."""
    bill_id: int
    account_id: int
    consumer_no: str
    branch_id: int
    branch_code: str
    branch_name: str
    provider_id: int
    provider_name: str
    provider_gst_no: str | None
    utility_type: str
    billing_year: int
    billing_month: int
    issue_date: date | None
    due_date: date
    amount_payable: Decimal
    amount_after_due: Decimal | None
    units_consumed: Decimal | None
    gst_amount: Decimal | None
    income_tax_amount: Decimal | None
    tax_amount: Decimal | None
    total_tax: Decimal | None
    arrears: Decimal | None
    current_expense: Decimal | None
    ocr_confidence: Decimal | None
    current_status: str | None
    retrieved_at: datetime
    created_at: datetime


class BulkMarkPaidRequest(BaseModel):
    bill_ids: list[int]
    note: str | None = None


class BulkMarkPaidResponse(BaseModel):
    succeeded: list[int]
    already_paid: list[int]
    failed: list[int]


class StatusUpdateRequest(BaseModel):
    """
    Body for POST /bills/{bill_id}/status.

    Only "PAID" is accepted as a value — the Literal type enforces this at the
    Pydantic layer so the endpoint never has to check it manually.
    """
    status: Literal["PAID"]
    note: str | None = None


class StatusUpdateResponse(BaseModel):
    """Response returned after a successful status change."""
    bill_id: int
    new_status: str
    detail: str


class StatusHistoryEntry(BaseModel):
    """One row from bill_status_history, with the changer's display name resolved."""
    status_id: int
    bill_id: int
    status: str
    is_manual: bool
    changed_by: int | None
    changed_by_name: str | None
    note: str | None
    changed_at: datetime


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _latest_status_subquery():
    """
    Return a subquery that finds the most recent status_id for each bill.

    We use MAX(status_id) rather than MAX(changed_at) because status_id is
    auto-increment — it gives us a stable tie-breaker with no timestamp ties.
    """
    return (
        select(
            BillStatusHistory.bill_id,
            func.max(BillStatusHistory.status_id).label("max_status_id"),
        )
        .group_by(BillStatusHistory.bill_id)
        .subquery()
    )


def _get_bill_or_404(db: Session, bill_id: int) -> Bill:
    """Load a Bill by PK. Raises HTTP 404 if it doesn't exist."""
    bill = db.get(Bill, bill_id)
    if bill is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Bill {bill_id} not found",
        )
    return bill


# Columns available for server-side sorting.
_SORT_COLUMNS = {
    "billing_year":   Bill.billing_year,
    "amount_payable": Bill.amount_payable,
    "due_date":       Bill.due_date,
    "branch_name":    Branch.branch_name,
    "status":         BillStatusHistory.status,
}


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("/", response_model=BillsPage)
def list_bills(
    account_id:        int | None        = Query(default=None, description="Filter by account"),
    branch_id:         int | None        = Query(default=None, description="Filter by branch"),
    region_id:         int | None        = Query(default=None, description="Filter by region"),
    area_id:           int | None        = Query(default=None, description="Filter by area"),
    provider_id:       int | None        = Query(default=None, description="Filter by utility provider"),
    region_ids:        list[int]         = Query(default=[], description="Filter by multiple regions"),
    area_ids:          list[int]         = Query(default=[], description="Filter by multiple areas"),
    provider_ids:      list[int]         = Query(default=[], description="Filter by multiple providers"),
    statuses:          list[str]         = Query(default=[], description="Filter by multiple statuses"),
    billing_month:     int | None        = Query(default=None, ge=1, le=12),
    billing_year:      int | None        = Query(default=None, description="Exact billing year"),
    billing_year_from: int | None        = Query(default=None, description="Billing year >= value"),
    billing_year_to:   int | None        = Query(default=None, description="Billing year <= value"),
    due_date_from:     date | None       = Query(default=None, description="Due date >= value"),
    due_date_to:       date | None       = Query(default=None, description="Due date <= value"),
    bill_status:       BillStatus | None = Query(default=None, alias="status"),
    search:            str | None        = Query(default=None, max_length=100,
                                                 description="Search consumer_no or branch_name"),
    sort_by:           str               = Query(default="billing_year"),
    sort_dir:          str               = Query(default="desc", pattern="^(asc|desc)$"),
    limit:             int               = Query(default=50, ge=1, le=200),
    offset:            int               = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> BillsPage:
    """
    Return paginated bills with branch, provider, all financial columns,
    and each bill's current status.

    Filters combine with AND logic. The text search matches consumer_no or
    branch_name (case-insensitive). Sorting uses a stable bill_id tie-breaker.
    """
    latest_sq = _latest_status_subquery()

    def _apply_joins(q):
        """Attach all required joins to the given select() statement."""
        return (
            q
            .join(UtilityAccount,  Bill.account_id               == UtilityAccount.account_id)
            .join(Branch,          UtilityAccount.branch_id       == Branch.branch_id)
            .join(Area,            Branch.area_id                 == Area.area_id)
            .join(Region,          Area.region_id                 == Region.region_id)
            .join(UtilityProvider, UtilityAccount.provider_id     == UtilityProvider.provider_id)
            .join(UtilityType,     UtilityProvider.utility_type_id == UtilityType.utility_type_id)
            .outerjoin(latest_sq,         Bill.bill_id == latest_sq.c.bill_id)
            .outerjoin(BillStatusHistory, BillStatusHistory.status_id == latest_sq.c.max_status_id)
        )

    # Build WHERE clauses once, apply to both count and items queries.
    where: list = []
    if account_id is not None:
        where.append(Bill.account_id == account_id)
    if branch_id is not None:
        where.append(Branch.branch_id == branch_id)

    # Region: _region_scope always wins (locked RU), then list, then single value
    if _region_scope is not None:
        where.append(Region.region_id == _region_scope)
    elif region_ids:
        where.append(Region.region_id.in_(region_ids))
    elif region_id is not None:
        where.append(Region.region_id == region_id)

    # Area: list takes precedence over single value
    if area_ids:
        where.append(Area.area_id.in_(area_ids))
    elif area_id is not None:
        where.append(Area.area_id == area_id)

    # Provider: list takes precedence over single value
    if provider_ids:
        where.append(UtilityProvider.provider_id.in_(provider_ids))
    elif provider_id is not None:
        where.append(UtilityProvider.provider_id == provider_id)

    if billing_month is not None:
        where.append(Bill.billing_month == billing_month)
    if billing_year is not None:
        where.append(Bill.billing_year == billing_year)
    if billing_year_from is not None:
        where.append(Bill.billing_year >= billing_year_from)
    if billing_year_to is not None:
        where.append(Bill.billing_year <= billing_year_to)
    if due_date_from is not None:
        where.append(Bill.due_date >= due_date_from)
    if due_date_to is not None:
        where.append(Bill.due_date <= due_date_to)

    # Status: list takes precedence over single value
    if statuses:
        valid_enums = [BillStatus(s) for s in statuses if s in {e.value for e in BillStatus}]
        if valid_enums:
            where.append(BillStatusHistory.status.in_(valid_enums))
    elif bill_status is not None:
        where.append(BillStatusHistory.status == bill_status)

    if search:
        like = f"%{search}%"
        where.append(or_(
            UtilityAccount.consumer_no.ilike(like),
            Branch.branch_name.ilike(like),
        ))

    # Count total matching rows for the pagination footer.
    count_q = _apply_joins(select(func.count(Bill.bill_id)))
    for w in where:
        count_q = count_q.where(w)
    total: int = db.scalar(count_q) or 0

    # Sorting — fall back to billing_year for unknown sort_by values.
    sort_col   = _SORT_COLUMNS.get(sort_by, Bill.billing_year)
    order_expr = sort_col.asc() if sort_dir == "asc" else sort_col.desc()

    # Items query — includes UtilityAccount so consumer_no is accessible.
    items_q = _apply_joins(
        select(Bill, Branch, UtilityAccount, UtilityProvider, UtilityType, BillStatusHistory)
    )
    for w in where:
        items_q = items_q.where(w)
    items_q = items_q.order_by(order_expr, Bill.bill_id.desc()).limit(limit).offset(offset)

    rows = db.execute(items_q).all()

    items = [
        BillSummary(
            bill_id=b.bill_id,
            account_id=b.account_id,
            branch_id=br.branch_id,
            branch_code=br.branch_code,
            branch_name=br.branch_name,
            consumer_no=acct.consumer_no,
            provider_id=p.provider_id,
            provider_name=p.provider_name,
            utility_type=t.type_name,
            billing_year=b.billing_year,
            billing_month=b.billing_month,
            due_date=b.due_date,
            amount_payable=b.amount_payable,
            units_consumed=b.units_consumed,
            gst_amount=b.gst_amount,
            income_tax_amount=b.income_tax_amount,
            tax_amount=b.tax_amount,
            arrears=b.arrears,
            current_expense=b.current_expense,
            current_status=h.status.value if h is not None else None,
            retrieved_at=b.retrieved_at,
        )
        for b, br, acct, p, t, h in rows
    ]

    return BillsPage(items=items, total=total)


@router.post("/bulk-mark-paid", response_model=BulkMarkPaidResponse, status_code=status.HTTP_200_OK)
def bulk_mark_paid(
    body: BulkMarkPaidRequest,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> BulkMarkPaidResponse:
    """
    Mark multiple bills as PAID in one request.

    Each bill is processed independently — already-PAID bills are skipped (not an
    error), bills outside the caller's region scope are recorded as failed.
    Returns three lists: succeeded, already_paid, failed.
    """
    succeeded, already_paid, failed = [], [], []

    for bill_id in body.bill_ids:
        try:
            bill = db.get(Bill, bill_id)
            if bill is None:
                failed.append(bill_id)
                continue

            if _region_scope is not None:
                in_scope = db.execute(
                    select(Bill.bill_id)
                    .join(UtilityAccount, Bill.account_id == UtilityAccount.account_id)
                    .join(Branch,         UtilityAccount.branch_id == Branch.branch_id)
                    .join(Area,           Branch.area_id == Area.area_id)
                    .where(Bill.bill_id == bill_id, Area.region_id == _region_scope)
                ).one_or_none()
                if in_scope is None:
                    failed.append(bill_id)
                    continue

            latest = db.scalar(
                select(BillStatusHistory)
                .where(BillStatusHistory.bill_id == bill_id)
                .order_by(BillStatusHistory.status_id.desc())
                .limit(1)
            )
            if latest is not None and latest.status == BillStatus.PAID:
                already_paid.append(bill_id)
                continue

            previous_status = latest.status.value if latest is not None else None
            db.add(BillStatusHistory(
                bill_id=bill_id,
                status=BillStatus.PAID,
                is_manual=True,
                changed_by=admin.user_id,
                note=body.note,
            ))
            write_audit(
                db,
                actor_id=admin.user_id,
                action="BILL_MARK_PAID",
                entity_type="bill",
                entity_id=bill_id,
                before={"status": previous_status},
                after={"status": BillStatus.PAID.value, "note": body.note, "is_manual": True},
            )
            auto_resolve(db, alert_type=AlertType.OVERDUE_BILL, entity_type="bill",
                         entity_id=bill_id, resolved_by=admin.user_id)
            succeeded.append(bill_id)
        except Exception:
            failed.append(bill_id)

    db.commit()
    return BulkMarkPaidResponse(succeeded=succeeded, already_paid=already_paid, failed=failed)


@router.get("/{bill_id}", response_model=BillDetail)
def get_bill(
    bill_id: int,
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> BillDetail:
    """
    Return full detail for one bill — account info, branch, provider,
    utility type, all financial figures, and the current status.

    Returns 404 if the bill does not exist or is outside the user's region scope.
    """
    latest_sq = _latest_status_subquery()

    stmt = (
        select(Bill, UtilityAccount, Branch, UtilityProvider, UtilityType, BillStatusHistory)
        .join(UtilityAccount,  Bill.account_id             == UtilityAccount.account_id)
        .join(Branch,          UtilityAccount.branch_id     == Branch.branch_id)
        .join(Area,            Branch.area_id               == Area.area_id)
        .join(Region,          Area.region_id               == Region.region_id)
        .join(UtilityProvider, UtilityAccount.provider_id   == UtilityProvider.provider_id)
        .join(UtilityType,     UtilityProvider.utility_type_id == UtilityType.utility_type_id)
        .outerjoin(latest_sq,         Bill.bill_id == latest_sq.c.bill_id)
        .outerjoin(BillStatusHistory, BillStatusHistory.status_id == latest_sq.c.max_status_id)
        .where(Bill.bill_id == bill_id)
    )
    if _region_scope is not None:
        stmt = stmt.where(Region.region_id == _region_scope)

    row = db.execute(stmt).one_or_none()

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Bill {bill_id} not found",
        )

    b, acct, br, p, t, h = row
    # Prefer the stored single tax total; fall back to GST + income tax for old bills.
    total_tax = b.tax_amount
    if total_tax is None and (b.gst_amount is not None or b.income_tax_amount is not None):
        total_tax = (b.gst_amount or Decimal("0")) + (b.income_tax_amount or Decimal("0"))
    return BillDetail(
        bill_id=b.bill_id,
        account_id=b.account_id,
        consumer_no=acct.consumer_no,
        branch_id=br.branch_id,
        branch_code=br.branch_code,
        branch_name=br.branch_name,
        provider_id=p.provider_id,
        provider_name=p.provider_name,
        provider_gst_no=p.gst_no,
        utility_type=t.type_name,
        billing_year=b.billing_year,
        billing_month=b.billing_month,
        issue_date=b.issue_date,
        due_date=b.due_date,
        amount_payable=b.amount_payable,
        amount_after_due=b.amount_after_due,
        units_consumed=b.units_consumed,
        gst_amount=b.gst_amount,
        income_tax_amount=b.income_tax_amount,
        tax_amount=b.tax_amount,
        total_tax=total_tax,
        arrears=b.arrears,
        current_expense=b.current_expense,
        ocr_confidence=b.ocr_confidence,
        current_status=h.status.value if h is not None else None,
        retrieved_at=b.retrieved_at,
        created_at=b.created_at,
    )


@router.post(
    "/{bill_id}/status",
    response_model=StatusUpdateResponse,
    status_code=status.HTTP_201_CREATED,
)
def mark_bill_paid(
    bill_id: int,
    body: StatusUpdateRequest,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> StatusUpdateResponse:
    """
    Manually mark a bill as PAID.

    Business rules:
    - Only PAID is accepted (enforced by the request schema's Literal type).
    - Rejected with HTTP 409 if the bill is already PAID.
    - Inserts one row into bill_status_history with is_manual=True.
    - The bill row itself is NEVER touched — it is immutable.
    - An audit log entry is written in the same transaction.
    - Regional Users may only mark bills in their assigned region.
    """
    _get_bill_or_404(db, bill_id)

    # Region scope enforcement: verify the bill belongs to the user's region
    if _region_scope is not None:
        row = db.execute(
            select(Bill.bill_id)
            .join(UtilityAccount, Bill.account_id == UtilityAccount.account_id)
            .join(Branch,         UtilityAccount.branch_id == Branch.branch_id)
            .join(Area,           Branch.area_id == Area.area_id)
            .where(Bill.bill_id == bill_id, Area.region_id == _region_scope)
        ).one_or_none()
        if row is None:
            raise HTTPException(status_code=404, detail=f"Bill {bill_id} not found")

    latest = db.scalar(
        select(BillStatusHistory)
        .where(BillStatusHistory.bill_id == bill_id)
        .order_by(BillStatusHistory.status_id.desc())
        .limit(1)
    )

    if latest is not None and latest.status == BillStatus.PAID:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bill is already marked as PAID",
        )

    previous_status = latest.status.value if latest is not None else None

    db.add(BillStatusHistory(
        bill_id=bill_id,
        status=BillStatus.PAID,
        is_manual=True,
        changed_by=admin.user_id,
        note=body.note,
    ))

    write_audit(
        db,
        actor_id=admin.user_id,
        action="BILL_MARK_PAID",
        entity_type="bill",
        entity_id=bill_id,
        before={"status": previous_status},
        after={"status": BillStatus.PAID.value, "note": body.note, "is_manual": True},
    )

    # Auto-resolve any OPEN/ACKNOWLEDGED overdue alert for this bill now that it is PAID.
    # resolved_by = admin.user_id so the audit trail shows who triggered the resolve.
    auto_resolve(
        db,
        alert_type  = AlertType.OVERDUE_BILL,
        entity_type = "bill",
        entity_id   = bill_id,
        resolved_by = admin.user_id,
    )

    db.commit()

    return StatusUpdateResponse(
        bill_id=bill_id,
        new_status=BillStatus.PAID.value,
        detail="Bill successfully marked as PAID",
    )


@router.get("/{bill_id}/history", response_model=list[StatusHistoryEntry])
def get_bill_history(
    bill_id: int,
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> list[StatusHistoryEntry]:
    """
    Return the complete status history for a bill, most recent entry first.

    Returns 404 if the bill does not exist (rather than an empty list,
    which would be ambiguous for a non-existent bill vs. one with no history).
    """
    _get_bill_or_404(db, bill_id)

    if _region_scope is not None:
        row = db.execute(
            select(Bill.bill_id)
            .join(UtilityAccount, Bill.account_id == UtilityAccount.account_id)
            .join(Branch,         UtilityAccount.branch_id == Branch.branch_id)
            .join(Area,           Branch.area_id == Area.area_id)
            .where(Bill.bill_id == bill_id, Area.region_id == _region_scope)
        ).one_or_none()
        if row is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                                detail=f"Bill {bill_id} not found")

    # Outer-join AdminUser so we can resolve changed_by → display name for manual entries.
    # ASC order: oldest at top, newest at bottom, matching the timeline direction in the UI.
    rows = db.execute(
        select(BillStatusHistory, AdminUser)
        .outerjoin(AdminUser, BillStatusHistory.changed_by == AdminUser.user_id)
        .where(BillStatusHistory.bill_id == bill_id)
        .order_by(BillStatusHistory.status_id.asc())
    ).all()

    return [
        StatusHistoryEntry(
            status_id=h.status_id,
            bill_id=h.bill_id,
            status=h.status.value,
            is_manual=h.is_manual,
            changed_by=h.changed_by,
            changed_by_name=(u.full_name or u.username) if u is not None else None,
            note=h.note,
            changed_at=h.changed_at,
        )
        for h, u in rows
    ]
