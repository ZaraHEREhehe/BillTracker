"""
Utility Accounts API.

Covers all lifecycle operations on utility accounts:
listing with filters, viewing detail, updating fields, and browsing bills.

All endpoints require a valid JWT (Bearer token).
"""
from datetime import date, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db
from app.core.audit import write_audit
from app.db.models.bill import Bill
from app.db.models.branch import Branch
from app.db.models.system import AdminUser
from app.db.models.utility import (
    BillingCycle,
    UtilityAccount,
    UtilityAccountChange,
    UtilityProvider,
    UtilityType,
)

router = APIRouter(tags=["accounts"])


# ---------------------------------------------------------------------------
# Response / request schemas
# ---------------------------------------------------------------------------

class AccountSummary(BaseModel):
    """Lightweight account info returned by the list endpoint."""
    account_id: int
    branch_id: int
    branch_name: str
    provider_id: int
    provider_name: str
    utility_type: str
    consumer_no: str
    reference_no: str | None
    account_label: str | None
    billing_cycle: str
    is_active: bool
    created_at: datetime


class AccountDetail(BaseModel):
    """Full account info including branch, provider, and utility type."""
    account_id: int
    branch_id: int
    branch_name: str
    provider_id: int
    provider_name: str
    utility_type: str
    consumer_no: str
    reference_no: str | None
    account_label: str | None
    billing_cycle: str
    is_active: bool
    created_at: datetime
    updated_at: datetime


class AccountUpdate(BaseModel):
    """
    Fields the caller may change on an account.
    Any field you omit will be left exactly as it is.
    """
    consumer_no: str | None = None
    reference_no: str | None = None
    billing_cycle: BillingCycle | None = None
    is_active: bool | None = None


class BillSummary(BaseModel):
    """One bill record as returned by the account's bills endpoint."""
    bill_id: int
    account_id: int
    billing_year: int
    billing_month: int
    issue_date: date | None
    due_date: date
    amount_payable: Decimal
    amount_after_due: Decimal | None
    units_consumed: Decimal | None
    ocr_confidence: Decimal | None
    retrieved_at: datetime
    created_at: datetime


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _fetch_account_row(db: Session, account_id: int):
    """
    Fetch the raw query row for one account, joining in the branch,
    provider, and utility type. Returns None if the account doesn't exist.
    """
    return db.execute(
        select(UtilityAccount, Branch, UtilityProvider, UtilityType)
        .join(Branch,          UtilityAccount.branch_id        == Branch.branch_id)
        .join(UtilityProvider, UtilityAccount.provider_id      == UtilityProvider.provider_id)
        .join(UtilityType,     UtilityProvider.utility_type_id == UtilityType.utility_type_id)
        .where(UtilityAccount.account_id == account_id)
    ).one_or_none()


def _row_to_detail(row) -> AccountDetail:
    """
    Convert a (UtilityAccount, Branch, UtilityProvider, UtilityType) result
    row into the AccountDetail response model.
    """
    acct, branch, provider, util_type = row
    return AccountDetail(
        account_id=acct.account_id,
        branch_id=acct.branch_id,
        branch_name=branch.branch_name,
        provider_id=acct.provider_id,
        provider_name=provider.provider_name,
        utility_type=util_type.type_name,
        consumer_no=acct.consumer_no,
        reference_no=acct.reference_no,
        account_label=acct.account_label,
        billing_cycle=acct.billing_cycle.value,
        is_active=acct.is_active,
        created_at=acct.created_at,
        updated_at=acct.updated_at,
    )


def _to_str(value) -> str | None:
    """
    Convert a field value to a string for storage in the change-history table.
    Booleans become 'True'/'False', enums use their .value, None stays None.
    """
    if value is None:
        return None
    if isinstance(value, bool):
        return str(value)
    if hasattr(value, "value"):  # handles str-enum types like BillingCycle
        return value.value
    return str(value)


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("/", response_model=list[AccountSummary])
def list_accounts(
    branch_id:     int | None          = Query(default=None, description="Filter by branch"),
    provider_id:   int | None          = Query(default=None, description="Filter by provider"),
    is_active:     bool | None         = Query(default=None, description="Filter by active status"),
    billing_cycle: BillingCycle | None = Query(default=None, description="Filter by billing cycle"),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> list[AccountSummary]:
    """
    Return all utility accounts with their branch, provider, and utility type info.

    All four filters are optional and can be combined freely:
    - branch_id:     only accounts at this branch
    - provider_id:   only accounts with this utility provider
    - is_active:     true = active only, false = inactive only
    - billing_cycle: MONTHLY, BIMONTHLY, or QUARTERLY
    """
    # Join in branch, provider, and utility type so we can return their names
    # and also filter on them without a second query.
    query = (
        select(UtilityAccount, Branch, UtilityProvider, UtilityType)
        .join(Branch,          UtilityAccount.branch_id        == Branch.branch_id)
        .join(UtilityProvider, UtilityAccount.provider_id      == UtilityProvider.provider_id)
        .join(UtilityType,     UtilityProvider.utility_type_id == UtilityType.utility_type_id)
        .order_by(UtilityAccount.account_id)
    )

    if branch_id is not None:
        query = query.where(UtilityAccount.branch_id == branch_id)
    if provider_id is not None:
        query = query.where(UtilityAccount.provider_id == provider_id)
    if is_active is not None:
        query = query.where(UtilityAccount.is_active == is_active)
    if billing_cycle is not None:
        query = query.where(UtilityAccount.billing_cycle == billing_cycle)

    rows = db.execute(query).all()

    return [
        AccountSummary(
            account_id=a.account_id,
            branch_id=a.branch_id,
            branch_name=b.branch_name,
            provider_id=a.provider_id,
            provider_name=p.provider_name,
            utility_type=t.type_name,
            consumer_no=a.consumer_no,
            reference_no=a.reference_no,
            account_label=a.account_label,
            billing_cycle=a.billing_cycle.value,
            is_active=a.is_active,
            created_at=a.created_at,
        )
        for a, b, p, t in rows
    ]


@router.get("/{account_id}", response_model=AccountDetail)
def get_account(
    account_id: int,
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> AccountDetail:
    """
    Return full detail for one utility account, including branch name,
    provider name, and utility type. Returns 404 if the account doesn't exist.
    """
    row = _fetch_account_row(db, account_id)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Account {account_id} not found",
        )
    return _row_to_detail(row)


@router.put("/{account_id}", response_model=AccountDetail)
def update_account(
    account_id: int,
    body: AccountUpdate,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
) -> AccountDetail:
    """
    Update a utility account's consumer number, reference number,
    billing cycle, or active status.

    For each field that actually changes value, one row is written to
    utility_account_change (field-level history so you can see exactly what changed).

    One row is also written to audit_log covering the whole update operation.

    All writes — the account update, the field-change rows, and the audit log —
    are committed together in a single transaction.
    """
    # Load the account — 404 if it doesn't exist.
    acct: UtilityAccount | None = db.get(UtilityAccount, account_id)
    if acct is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Account {account_id} not found",
        )

    # Snapshot all updatable fields BEFORE making any changes.
    before_snapshot = {
        "consumer_no":   acct.consumer_no,
        "reference_no":  acct.reference_no,
        "billing_cycle": acct.billing_cycle.value,
        "is_active":     acct.is_active,
    }

    # Walk through each updatable field.
    # If the caller provided a new value AND it differs from the current value,
    # write a change-history row and apply the update to the ORM object.
    updatable: list[tuple[str, object, object]] = [
        ("consumer_no",   acct.consumer_no,  body.consumer_no),
        ("reference_no",  acct.reference_no, body.reference_no),
        ("billing_cycle", acct.billing_cycle, body.billing_cycle),
        ("is_active",     acct.is_active,    body.is_active),
    ]

    for field_name, old_val, new_val in updatable:
        # The caller didn't include this field — skip it.
        if new_val is None:
            continue
        # The value isn't actually changing — skip it.
        if _to_str(old_val) == _to_str(new_val):
            continue

        # Record this specific field change in the history table.
        db.add(UtilityAccountChange(
            account_id=account_id,
            field_name=field_name,
            old_value=_to_str(old_val),
            new_value=_to_str(new_val),
            changed_by=admin.user_id,
        ))

        # Apply the new value to the account object.
        setattr(acct, field_name, new_val)

    # Snapshot AFTER applying all changes.
    after_snapshot = {
        "consumer_no":   acct.consumer_no,
        "reference_no":  acct.reference_no,
        "billing_cycle": acct.billing_cycle.value,
        "is_active":     acct.is_active,
    }

    # Write one summary audit entry that covers the entire PUT operation.
    write_audit(
        db,
        actor_id=admin.user_id,
        action="ACCOUNT_UPDATE",
        entity_type="utility_account",
        entity_id=account_id,
        before=before_snapshot,
        after=after_snapshot,
    )

    # Commit the account update, field-change rows, and audit log all at once.
    db.commit()

    # Re-fetch the full detail so the response reflects the committed state,
    # including the fresh updated_at timestamp from the database.
    return _row_to_detail(_fetch_account_row(db, account_id))


@router.get("/{account_id}/bills", response_model=list[BillSummary])
def list_account_bills(
    account_id: int,
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> list[BillSummary]:
    """
    Return all bills for a utility account, most recent first.

    Results are ordered by billing_year descending, then billing_month descending,
    so the newest bill always appears at the top.

    Returns 404 if the account doesn't exist (rather than an empty list,
    which would be ambiguous — it could mean the account has no bills yet).
    """
    # Check the account exists so we don't silently return [] for a bad ID.
    if db.get(UtilityAccount, account_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Account {account_id} not found",
        )

    bills = db.scalars(
        select(Bill)
        .where(Bill.account_id == account_id)
        .order_by(Bill.billing_year.desc(), Bill.billing_month.desc())
    ).all()

    return [
        BillSummary(
            bill_id=b.bill_id,
            account_id=b.account_id,
            billing_year=b.billing_year,
            billing_month=b.billing_month,
            issue_date=b.issue_date,
            due_date=b.due_date,
            amount_payable=b.amount_payable,
            amount_after_due=b.amount_after_due,
            units_consumed=b.units_consumed,
            ocr_confidence=b.ocr_confidence,
            retrieved_at=b.retrieved_at,
            created_at=b.created_at,
        )
        for b in bills
    ]
