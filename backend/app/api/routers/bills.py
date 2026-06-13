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
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db
from app.core.audit import write_audit
from app.db.models.bill import Bill, BillStatus, BillStatusHistory
from app.db.models.branch import Branch
from app.db.models.system import AdminUser
from app.db.models.utility import UtilityAccount, UtilityProvider, UtilityType

router = APIRouter(tags=["bills"])


# ---------------------------------------------------------------------------
# Response / request schemas
# ---------------------------------------------------------------------------

class BillSummary(BaseModel):
    """Lightweight bill info returned by the list endpoint."""
    bill_id: int
    account_id: int
    branch_id: int
    branch_name: str
    provider_name: str
    utility_type: str
    billing_year: int
    billing_month: int
    due_date: date
    amount_payable: Decimal
    current_status: str | None  # None if no status history exists yet
    retrieved_at: datetime


class BillDetail(BaseModel):
    """Full bill info including account, branch, provider, and current status."""
    bill_id: int
    account_id: int
    consumer_no: str
    branch_id: int
    branch_name: str
    provider_id: int
    provider_name: str
    utility_type: str
    billing_year: int
    billing_month: int
    issue_date: date | None
    due_date: date
    amount_payable: Decimal
    amount_after_due: Decimal | None
    units_consumed: Decimal | None
    ocr_confidence: Decimal | None
    current_status: str | None
    retrieved_at: datetime
    created_at: datetime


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
    """One row from bill_status_history."""
    status_id: int
    bill_id: int
    status: str
    is_manual: bool
    changed_by: int | None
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


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("/", response_model=list[BillSummary])
def list_bills(
    account_id:    int | None        = Query(default=None, description="Filter by account"),
    branch_id:     int | None        = Query(default=None, description="Filter by branch"),
    billing_month: int | None        = Query(default=None, ge=1, le=12, description="Month 1–12"),
    billing_year:  int | None        = Query(default=None, description="e.g. 2024"),
    bill_status:   BillStatus | None = Query(default=None, alias="status",
                                             description="UNPAID, OVERDUE, or PAID"),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> list[BillSummary]:
    """
    Return all bills with branch name, provider name, and each bill's current status.

    'Current status' is the most recent row in bill_status_history for that bill.
    Bills that have no status history yet show current_status as null.

    All five filters are optional and combinable. When filtering by status,
    bills with no history rows are excluded (they have no status to match).
    """
    latest_sq = _latest_status_subquery()

    # Join Bill through UtilityAccount to reach Branch, Provider, and UtilityType.
    # Outer-join the latest status subquery so bills without any history still appear
    # (unless a status filter is applied, which will then exclude them).
    query = (
        select(Bill, Branch, UtilityProvider, UtilityType, BillStatusHistory)
        .join(UtilityAccount,  Bill.account_id             == UtilityAccount.account_id)
        .join(Branch,          UtilityAccount.branch_id     == Branch.branch_id)
        .join(UtilityProvider, UtilityAccount.provider_id   == UtilityProvider.provider_id)
        .join(UtilityType,     UtilityProvider.utility_type_id == UtilityType.utility_type_id)
        .outerjoin(latest_sq,         Bill.bill_id == latest_sq.c.bill_id)
        .outerjoin(BillStatusHistory, BillStatusHistory.status_id == latest_sq.c.max_status_id)
        .order_by(Bill.billing_year.desc(), Bill.billing_month.desc(), Bill.bill_id.desc())
    )

    if account_id is not None:
        query = query.where(Bill.account_id == account_id)
    if branch_id is not None:
        query = query.where(UtilityAccount.branch_id == branch_id)
    if billing_month is not None:
        query = query.where(Bill.billing_month == billing_month)
    if billing_year is not None:
        query = query.where(Bill.billing_year == billing_year)
    if bill_status is not None:
        # Applying a WHERE on the outer-joined table implicitly excludes NULLs,
        # so bills with no history are excluded when a status filter is active.
        query = query.where(BillStatusHistory.status == bill_status)

    rows = db.execute(query).all()

    return [
        BillSummary(
            bill_id=b.bill_id,
            account_id=b.account_id,
            branch_id=br.branch_id,
            branch_name=br.branch_name,
            provider_name=p.provider_name,
            utility_type=t.type_name,
            billing_year=b.billing_year,
            billing_month=b.billing_month,
            due_date=b.due_date,
            amount_payable=b.amount_payable,
            current_status=h.status.value if h is not None else None,
            retrieved_at=b.retrieved_at,
        )
        for b, br, p, t, h in rows
    ]


@router.get("/{bill_id}", response_model=BillDetail)
def get_bill(
    bill_id: int,
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> BillDetail:
    """
    Return full detail for one bill — account info, branch, provider,
    utility type, all financial figures, and the current status.

    Returns 404 if the bill does not exist.
    """
    latest_sq = _latest_status_subquery()

    row = db.execute(
        select(Bill, UtilityAccount, Branch, UtilityProvider, UtilityType, BillStatusHistory)
        .join(UtilityAccount,  Bill.account_id             == UtilityAccount.account_id)
        .join(Branch,          UtilityAccount.branch_id     == Branch.branch_id)
        .join(UtilityProvider, UtilityAccount.provider_id   == UtilityProvider.provider_id)
        .join(UtilityType,     UtilityProvider.utility_type_id == UtilityType.utility_type_id)
        .outerjoin(latest_sq,         Bill.bill_id == latest_sq.c.bill_id)
        .outerjoin(BillStatusHistory, BillStatusHistory.status_id == latest_sq.c.max_status_id)
        .where(Bill.bill_id == bill_id)
    ).one_or_none()

    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Bill {bill_id} not found",
        )

    b, acct, br, p, t, h = row
    return BillDetail(
        bill_id=b.bill_id,
        account_id=b.account_id,
        consumer_no=acct.consumer_no,
        branch_id=br.branch_id,
        branch_name=br.branch_name,
        provider_id=p.provider_id,
        provider_name=p.provider_name,
        utility_type=t.type_name,
        billing_year=b.billing_year,
        billing_month=b.billing_month,
        issue_date=b.issue_date,
        due_date=b.due_date,
        amount_payable=b.amount_payable,
        amount_after_due=b.amount_after_due,
        units_consumed=b.units_consumed,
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
) -> StatusUpdateResponse:
    """
    Manually mark a bill as PAID.

    Business rules:
    - Only PAID is accepted (enforced by the request schema's Literal type).
    - Rejected with HTTP 409 if the bill is already PAID.
    - Inserts one row into bill_status_history with is_manual=True.
    - The bill row itself is NEVER touched — it is immutable.
    - An audit log entry is written in the same transaction.
    """
    # Confirm the bill exists. We read it but never modify it.
    _get_bill_or_404(db, bill_id)

    # Fetch the most recent status entry for this bill.
    # status_id is auto-increment, so the highest ID is the latest entry.
    latest = db.scalar(
        select(BillStatusHistory)
        .where(BillStatusHistory.bill_id == bill_id)
        .order_by(BillStatusHistory.status_id.desc())
        .limit(1)
    )

    # Guard: reject if already PAID to prevent duplicate payment entries.
    if latest is not None and latest.status == BillStatus.PAID:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bill is already marked as PAID",
        )

    previous_status = latest.status.value if latest is not None else None

    # Insert the new status history row. The bill table is NOT touched.
    db.add(BillStatusHistory(
        bill_id=bill_id,
        status=BillStatus.PAID,
        is_manual=True,
        changed_by=admin.user_id,
        note=body.note,
    ))

    # Write one audit entry covering this manual status change.
    write_audit(
        db,
        actor_id=admin.user_id,
        action="BILL_MARK_PAID",
        entity_type="bill",
        entity_id=bill_id,
        before={"status": previous_status},
        after={"status": BillStatus.PAID.value, "note": body.note, "is_manual": True},
    )

    # Commit the history row and audit entry together.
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
) -> list[StatusHistoryEntry]:
    """
    Return the complete status history for a bill, most recent entry first.

    Returns 404 if the bill does not exist (rather than an empty list,
    which would be ambiguous for a non-existent bill vs. one with no history).
    """
    # Check the bill exists so a bad ID gives 404, not an empty list.
    _get_bill_or_404(db, bill_id)

    history = db.scalars(
        select(BillStatusHistory)
        .where(BillStatusHistory.bill_id == bill_id)
        .order_by(BillStatusHistory.status_id.desc())
    ).all()

    return [
        StatusHistoryEntry(
            status_id=h.status_id,
            bill_id=h.bill_id,
            status=h.status.value,
            is_manual=h.is_manual,
            changed_by=h.changed_by,
            note=h.note,
            changed_at=h.changed_at,
        )
        for h in history
    ]
