"""
Utility Accounts API.

Covers all lifecycle operations on utility accounts:
listing with filters + pagination, viewing detail, updating fields, browsing
bills, and inspecting scrape health history.

All endpoints require a valid JWT (Bearer token).
"""
import io
from datetime import datetime, timedelta
from decimal import Decimal
from typing import Any, Literal

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from pydantic import BaseModel
from sqlalchemy import exists, func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db, get_region_scope, require_admin_or_above
from app.core.audit import write_audit
from app.core.provider_aliases import PROVIDER_ABBREVIATIONS
from app.db.models.bill import Bill
from app.db.models.branch import Area, Branch, Region
from app.db.models.scraping import ScrapeAttempt, ScrapeJob, ScrapeJobStatus
from app.db.models.system import AdminUser
from app.db.models.utility import (
    BillingCycle,
    UtilityAccount,
    UtilityAccountChange,
    UtilityProvider,
    UtilityType,
)

router = APIRouter(tags=["accounts"])

_MAX_UPLOAD_BYTES = 10 * 1024 * 1024   # 10 MB
_XLSX_MAGIC = b"PK\x03\x04"            # ZIP / OOXML magic bytes


# ---------------------------------------------------------------------------
# Response / request schemas
# ---------------------------------------------------------------------------

class AccountSummary(BaseModel):
    """Account info for the list endpoint — includes scrape health and bill stats."""
    account_id: int
    branch_id: int
    branch_code: str
    branch_name: str
    area_name: str
    region_desc: str
    provider_id: int
    provider_name: str
    provider_gst_no: str | None
    utility_type: str
    consumer_no: str
    reference_no: str | None
    account_label: str | None
    billing_cycle: str
    is_active: bool
    created_at: datetime
    # Scrape health derived from the most recent ScrapeJob for this account.
    # One of: SUCCESS / FAILED / RETRYING / RUNNING / SKIPPED / NEVER
    scrape_health: str
    scrape_job_id: int | None
    last_scrape_error: str | None
    last_scrape_at: datetime | None
    # Bill stats from a subquery over the bill table — zero extra queries per row.
    bill_count: int
    last_bill_year: int | None
    last_bill_month: int | None


class AccountsPage(BaseModel):
    """Paginated accounts response."""
    items: list[AccountSummary]
    total: int


class AccountDetail(BaseModel):
    """Full account info including branch, provider, and utility type."""
    account_id: int
    branch_id: int
    branch_name: str
    provider_id: int
    provider_name: str
    provider_gst_no: str | None
    utility_type: str
    consumer_no: str
    reference_no: str | None
    account_label: str | None
    billing_cycle: str
    is_active: bool
    created_at: datetime
    updated_at: datetime


class AccountCreate(BaseModel):
    """All fields required to create a new utility account."""
    branch_id:    int
    provider_id:  int
    consumer_no:  str
    reference_no: str | None = None
    billing_cycle: BillingCycle = BillingCycle.MONTHLY
    is_active:    bool = True


class AccountUpdate(BaseModel):
    """
    Fields the caller may change on an account.
    Any field you omit will be left exactly as it is.
    """
    consumer_no: str | None = None
    reference_no: str | None = None
    billing_cycle: BillingCycle | None = None
    is_active: bool | None = None


# ---------------------------------------------------------------------------
# Bulk-upload schemas
# ---------------------------------------------------------------------------

class AcctBulkDiffField(BaseModel):
    field:       str
    label:       str
    excel_value: Any
    db_value:    Any


class AcctBulkIssue(BaseModel):
    type:       str   # MISSING_FIELD | BRANCH_NOT_FOUND | PROVIDER_NOT_FOUND |
                      # DUPLICATE_IN_FILE
    message:    str
    resolution: str | None = None   # "provider_id" | None


class AcctBulkPreviewRow(BaseModel):
    row_num:      int
    state:        Literal["NEW", "UPDATE", "NO_CHANGE", "NEEDS_ATTENTION"]
    consumer_no:  str | None
    reference_no: str | None
    billing_cycle: str | None
    branch_code:  str | None
    provider_name: str | None
    provider_ntn:  str | None
    # Resolved IDs
    branch_id:    int | None
    provider_id:  int | None
    # Existing DB record (populated when (provider_id, consumer_no) already exists)
    db_account_id: int | None
    db_values:    dict | None
    diff:         list[AcctBulkDiffField] | None
    issues:       list[AcctBulkIssue] | None
    # Duplicate-detection key (normalized provider key + consumer_no)
    pair_key:     str | None


class AcctBulkPreviewSummary(BaseModel):
    new_count:             int
    update_count:          int
    no_change_count:       int
    needs_attention_count: int


class AcctBulkPreviewResponse(BaseModel):
    rows:    list[AcctBulkPreviewRow]
    summary: AcctBulkPreviewSummary


class AcctBulkCommitRow(BaseModel):
    """One confirmed row sent back by the frontend to the commit endpoint."""
    action:       Literal["CREATE", "UPDATE"]
    account_id:   int | None = None   # UPDATE only
    branch_id:    int
    provider_id:  int
    consumer_no:  str
    reference_no: str | None = None
    billing_cycle: str = "MONTHLY"
    is_active:    bool = True


class AcctBulkCommitRequest(BaseModel):
    rows: list[AcctBulkCommitRow]


class AcctBulkCommitReport(BaseModel):
    created_count: int
    updated_count: int
    errors:        list[str]


class BillSummary(BaseModel):
    """One bill record as returned by the account's bills endpoint."""
    bill_id: int
    account_id: int
    billing_year: int
    billing_month: int
    issue_date: datetime | None
    due_date: datetime
    amount_payable: Decimal
    amount_after_due: Decimal | None
    units_consumed: Decimal | None
    ocr_confidence: Decimal | None
    retrieved_at: datetime
    created_at: datetime


class ScrapeHistoryItem(BaseModel):
    """One scrape job with its most recent attempt, for the health tooltip."""
    job_id: int
    status: str
    last_error: str | None
    attempt_count: int
    scheduled_for: datetime
    started_at: datetime | None
    finished_at: datetime | None
    attempt_status: str | None


# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------

def _fetch_account_row(db: Session, account_id: int):
    """
    Fetch the raw query row for one account, joining in branch, provider,
    and utility type. Returns None if the account doesn't exist.
    """
    return db.execute(
        select(UtilityAccount, Branch, UtilityProvider, UtilityType)
        .join(Branch,          UtilityAccount.branch_id        == Branch.branch_id)
        .join(UtilityProvider, UtilityAccount.provider_id      == UtilityProvider.provider_id)
        .join(UtilityType,     UtilityProvider.utility_type_id == UtilityType.utility_type_id)
        .where(UtilityAccount.account_id == account_id)
    ).one_or_none()


def _row_to_detail(row) -> AccountDetail:
    acct, branch, provider, util_type = row
    return AccountDetail(
        account_id=acct.account_id,
        branch_id=acct.branch_id,
        branch_name=branch.branch_name,
        provider_id=acct.provider_id,
        provider_name=provider.provider_name,
        provider_gst_no=provider.gst_no,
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
    if value is None:
        return None
    if isinstance(value, bool):
        return str(value)
    if hasattr(value, "value"):
        return value.value
    return str(value)


def _derive_scrape_health(job: ScrapeJob | None) -> str:
    """
    Map the latest ScrapeJob's status to a frontend-facing health string.
    PENDING and RUNNING collapse to RUNNING so the UI only needs four states:
    NEVER / RUNNING / SUCCESS / FAILED / RETRYING / SKIPPED.
    """
    if job is None:
        return "NEVER"
    if job.status in (ScrapeJobStatus.PENDING, ScrapeJobStatus.RUNNING):
        return "RUNNING"
    return job.status.value


# Sort-column map (keyed by frontend sort_by value).
# Defined at module level but references to subquery columns are resolved
# inside the endpoint where those subqueries exist.
_STATIC_SORT_COLS = {
    "branch_name":   Branch.branch_name,
    "consumer_no":   UtilityAccount.consumer_no,
    "billing_cycle": UtilityAccount.billing_cycle,
    "is_active":     UtilityAccount.is_active,
}


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("/", response_model=AccountsPage)
def list_accounts(
    branch_id:             int | None          = Query(default=None, description="Filter by branch"),
    provider_id:           int | None          = Query(default=None, description="Filter by provider"),
    provider_ids:          list[int]           = Query(default=[], description="Filter by multiple providers"),
    is_active:             bool | None         = Query(default=None, description="Filter by active status"),
    billing_cycle:         list[BillingCycle] | None = Query(default=None, description="Filter by billing cycle(s)"),
    scrape_health:         list[str] | None    = Query(default=None, description="NEVER / SUCCESS / FAILED / RETRYING / RUNNING"),
    has_bills:             list[bool] | None   = Query(default=None, description="True = has bills, False = no bills yet"),
    recently_changed_days: int | None          = Query(default=None, ge=1, le=365, description="Accounts with a field change in the last N days"),
    search:                str | None          = Query(default=None, max_length=100, description="consumer_no or reference_no substring"),
    sort_by:               str                 = Query(default="branch_name"),
    sort_dir:              str                 = Query(default="asc", pattern="^(asc|desc)$"),
    limit:                 int                 = Query(default=50, ge=1, le=200),
    offset:                int                 = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> AccountsPage:
    """
    Return paginated utility accounts with branch info, provider, billing details,
    scrape health, and bill stats.

    Scrape health is derived from the most recent ScrapeJob per account via a
    MAX(job_id) subquery — no N+1 queries regardless of how many accounts match.
    Bill count and last billing period are similarly derived via a single subquery
    over the bill table, outer-joined into the main query.

    Filters combine with AND logic. Scrape health uses:
      - NEVER:    account has no scrape_job rows
      - RUNNING:  latest job is PENDING or RUNNING
      - SUCCESS / FAILED / RETRYING / SKIPPED: literal job status match
    """
    # ── Subquery 1: latest scrape_job per account ─────────────────────────────
    # We use MAX(job_id) rather than MAX(created_at) to get a stable tie-breaker
    # (job_id is auto-increment so it tracks insertion order faithfully).
    latest_job_sq = (
        select(
            ScrapeJob.account_id,
            func.max(ScrapeJob.job_id).label("latest_job_id"),
        )
        .group_by(ScrapeJob.account_id)
        .subquery()
    )

    # ── Subquery 2: bill count + most-recent billing period per account ───────
    # last_period is stored as YYYYMM (e.g. 202506) so that MAX() correctly
    # finds the chronologically latest bill even across year boundaries.
    bill_sq = (
        select(
            Bill.account_id,
            func.count(Bill.bill_id).label("bill_count"),
            func.max(Bill.billing_year * 100 + Bill.billing_month).label("last_period"),
        )
        .group_by(Bill.account_id)
        .subquery()
    )

    def _base(sel):
        """Attach all required joins to a select() statement."""
        return (
            sel
            .join(Branch,          UtilityAccount.branch_id        == Branch.branch_id)
            .join(Area,            Branch.area_id                   == Area.area_id)
            .join(Region,          Area.region_id                   == Region.region_id)
            .join(UtilityProvider, UtilityAccount.provider_id       == UtilityProvider.provider_id)
            .join(UtilityType,     UtilityProvider.utility_type_id  == UtilityType.utility_type_id)
            .outerjoin(latest_job_sq, UtilityAccount.account_id == latest_job_sq.c.account_id)
            .outerjoin(ScrapeJob,     ScrapeJob.job_id == latest_job_sq.c.latest_job_id)
            .outerjoin(bill_sq,       UtilityAccount.account_id == bill_sq.c.account_id)
        )

    # ── WHERE clauses (all optional, combined with AND) ───────────────────────
    where: list = []

    # Regional Users are locked to their region — override any caller-supplied filter.
    if _region_scope is not None:
        where.append(Region.region_id == _region_scope)

    if branch_id is not None:
        where.append(UtilityAccount.branch_id == branch_id)
    if provider_ids:
        where.append(UtilityAccount.provider_id.in_(provider_ids))
    elif provider_id is not None:
        where.append(UtilityAccount.provider_id == provider_id)
    if is_active is not None:
        where.append(UtilityAccount.is_active == is_active)
    if billing_cycle:
        where.append(UtilityAccount.billing_cycle.in_(billing_cycle))
    if search:
        term = f"%{search}%"
        where.append(or_(
            UtilityAccount.consumer_no.ilike(term),
            UtilityAccount.reference_no.ilike(term),
        ))

    # Scrape health filter works against the outer-joined ScrapeJob.
    # NEVER means no scrape_job row exists at all (job_id is NULL after outer-join).
    # RUNNING collapses PENDING and RUNNING so callers don't need to know both values.
    # Multiple selected values combine with OR.
    if scrape_health:
        health_clauses = []
        for value in scrape_health:
            if value == "NEVER":
                health_clauses.append(ScrapeJob.job_id.is_(None))
            elif value == "RUNNING":
                health_clauses.append(ScrapeJob.status.in_(
                    [ScrapeJobStatus.PENDING, ScrapeJobStatus.RUNNING]
                ))
            else:
                try:
                    health_clauses.append(ScrapeJob.status == ScrapeJobStatus[value])
                except KeyError:
                    pass  # unknown value — ignore
        if health_clauses:
            where.append(or_(*health_clauses))

    # has_bills: True = at least one bill; False = bill_sq gives NULL or 0.
    # Both selected → matches everything, same as no filter.
    if has_bills:
        bills_clauses = []
        if True in has_bills:
            bills_clauses.append(bill_sq.c.bill_count > 0)
        if False in has_bills:
            bills_clauses.append(
                (bill_sq.c.bill_count.is_(None)) | (bill_sq.c.bill_count == 0)
            )
        if bills_clauses:
            where.append(or_(*bills_clauses))

    # recently_changed_days: account must have a UtilityAccountChange row within cutoff.
    if recently_changed_days is not None:
        cutoff = datetime.utcnow() - timedelta(days=recently_changed_days)
        where.append(
            exists(
                select(UtilityAccountChange.change_id).where(
                    UtilityAccountChange.account_id == UtilityAccount.account_id,
                    UtilityAccountChange.changed_at >= cutoff,
                )
            )
        )

    # ── Sorting ───────────────────────────────────────────────────────────────
    sort_cols = {
        **_STATIC_SORT_COLS,
        "last_bill_date": bill_sq.c.last_period,
        "scrape_health":  ScrapeJob.status,
    }
    sort_col   = sort_cols.get(sort_by, Branch.branch_name)
    order_expr = sort_col.asc() if sort_dir == "asc" else sort_col.desc()

    # ── Count total matching rows for pagination footer ───────────────────────
    count_q = _base(select(func.count(UtilityAccount.account_id)))
    for w in where:
        count_q = count_q.where(w)
    total: int = db.scalar(count_q) or 0

    # ── Items query ───────────────────────────────────────────────────────────
    items_q = _base(
        select(
            UtilityAccount, Branch, Area, Region,
            UtilityProvider, UtilityType,
            ScrapeJob,
            bill_sq.c.bill_count,
            bill_sq.c.last_period,
        )
    )
    for w in where:
        items_q = items_q.where(w)
    items_q = (
        items_q
        .order_by(order_expr, UtilityAccount.account_id)
        .limit(limit)
        .offset(offset)
    )

    rows = db.execute(items_q).all()

    items = [
        AccountSummary(
            account_id=acct.account_id,
            branch_id=branch.branch_id,
            branch_code=branch.branch_code,
            branch_name=branch.branch_name,
            area_name=area.area_name,
            region_desc=region.region_desc,
            provider_id=provider.provider_id,
            provider_name=provider.provider_name,
            provider_gst_no=provider.gst_no,
            utility_type=ut.type_name,
            consumer_no=acct.consumer_no,
            reference_no=acct.reference_no,
            account_label=acct.account_label,
            billing_cycle=acct.billing_cycle.value,
            is_active=acct.is_active,
            created_at=acct.created_at,
            scrape_health=_derive_scrape_health(job),
            scrape_job_id=job.job_id if job else None,
            last_scrape_error=job.last_error if job else None,
            last_scrape_at=job.updated_at if job else None,
            bill_count=bill_count or 0,
            last_bill_year=(last_period // 100) if last_period else None,
            last_bill_month=(last_period % 100) if last_period else None,
        )
        for acct, branch, area, region, provider, ut, job, bill_count, last_period in rows
    ]

    return AccountsPage(items=items, total=total)


@router.get("/{account_id}", response_model=AccountDetail)
def get_account(
    account_id: int,
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> AccountDetail:
    """Return full detail for one utility account. Returns 404 if it doesn't exist."""
    row = _fetch_account_row(db, account_id)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Account {account_id} not found",
        )
    if _region_scope is not None:
        _, branch, _, _ = row
        area = db.get(Area, branch.area_id) if branch else None
        if area is None or area.region_id != _region_scope:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                                detail=f"Account {account_id} not found")
    return _row_to_detail(row)


@router.put("/{account_id}", response_model=AccountDetail)
def update_account(
    account_id: int,
    body: AccountUpdate,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_admin_or_above),
) -> AccountDetail:
    """
    Update a utility account's consumer number, reference number,
    billing cycle, or active status.

    For each field that actually changes value, one row is written to
    utility_account_change (field-level history). One row is also written
    to audit_log. All writes are committed together in a single transaction.
    """
    acct: UtilityAccount | None = db.get(UtilityAccount, account_id)
    if acct is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Account {account_id} not found",
        )

    before_snapshot = {
        "consumer_no":   acct.consumer_no,
        "reference_no":  acct.reference_no,
        "billing_cycle": acct.billing_cycle.value,
        "is_active":     acct.is_active,
    }

    updatable = [
        ("consumer_no",   acct.consumer_no,  body.consumer_no),
        ("reference_no",  acct.reference_no, body.reference_no),
        ("billing_cycle", acct.billing_cycle, body.billing_cycle),
        ("is_active",     acct.is_active,    body.is_active),
    ]

    for field_name, old_val, new_val in updatable:
        if new_val is None:
            continue
        if _to_str(old_val) == _to_str(new_val):
            continue
        db.add(UtilityAccountChange(
            account_id=account_id,
            field_name=field_name,
            old_value=_to_str(old_val),
            new_value=_to_str(new_val),
            changed_by=admin.user_id,
        ))
        setattr(acct, field_name, new_val)

    after_snapshot = {
        "consumer_no":   acct.consumer_no,
        "reference_no":  acct.reference_no,
        "billing_cycle": acct.billing_cycle.value,
        "is_active":     acct.is_active,
    }

    write_audit(
        db,
        actor_id=admin.user_id,
        action="ACCOUNT_UPDATE",
        entity_type="utility_account",
        entity_id=account_id,
        before=before_snapshot,
        after=after_snapshot,
    )

    db.commit()
    return _row_to_detail(_fetch_account_row(db, account_id))


@router.get("/{account_id}/bills", response_model=list[BillSummary])
def list_account_bills(
    account_id: int,
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> list[BillSummary]:
    """
    Return all bills for a utility account, most recent first.
    Returns 404 if the account doesn't exist.
    """
    acct = db.get(UtilityAccount, account_id)
    if acct is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Account {account_id} not found",
        )
    if _region_scope is not None:
        branch = db.get(Branch, acct.branch_id)
        area = db.get(Area, branch.area_id) if branch else None
        if area is None or area.region_id != _region_scope:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                                detail=f"Account {account_id} not found")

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


@router.post("/", response_model=AccountDetail, status_code=status.HTTP_201_CREATED)
def create_account(
    body: AccountCreate,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_admin_or_above),
) -> AccountDetail:
    """
    Create a new utility account.

    Returns 409 if (provider_id, consumer_no) already exists.
    Returns 422 if branch_id or provider_id do not exist.
    Writes one ACCOUNT_CREATE audit_log entry.
    """
    from app.db.models.branch import Branch as _Branch
    consumer = body.consumer_no.strip()
    if not consumer:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                            detail="Consumer No. is required.")

    if db.get(_Branch, body.branch_id) is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                            detail=f"Branch {body.branch_id} not found.")
    if db.get(UtilityProvider, body.provider_id) is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                            detail=f"Provider {body.provider_id} not found.")

    existing = db.scalar(
        select(UtilityAccount).where(
            UtilityAccount.provider_id == body.provider_id,
            UtilityAccount.consumer_no == consumer,
        )
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"An account with this Consumer No. already exists for the selected provider.",
        )

    try:
        cycle = BillingCycle(body.billing_cycle)
    except ValueError:
        cycle = BillingCycle.MONTHLY

    acct = UtilityAccount(
        branch_id=body.branch_id,
        provider_id=body.provider_id,
        consumer_no=consumer,
        reference_no=body.reference_no.strip() if body.reference_no else None,
        billing_cycle=cycle,
        is_active=body.is_active,
    )
    db.add(acct)
    db.flush()

    write_audit(
        db,
        actor_id=admin.user_id,
        action="ACCOUNT_CREATE",
        entity_type="utility_account",
        entity_id=acct.account_id,
        before=None,
        after={
            "branch_id":    acct.branch_id,
            "provider_id":  acct.provider_id,
            "consumer_no":  acct.consumer_no,
            "reference_no": acct.reference_no,
            "billing_cycle": acct.billing_cycle.value,
            "is_active":    acct.is_active,
        },
    )
    db.commit()
    return _row_to_detail(_fetch_account_row(db, acct.account_id))


# ---------------------------------------------------------------------------
# Bulk-upload helpers
# ---------------------------------------------------------------------------

_ACCT_COL_MAP: dict[str, str] = {
    "branch code":       "branch_code",
    "branchcode":        "branch_code",
    "branch":            "branch_code",
    "consumer no":       "consumer_no",
    "consumerno":        "consumer_no",
    "consumer number":   "consumer_no",
    "consumer":          "consumer_no",
    "reference no":      "reference_no",
    "referenceno":       "reference_no",
    "reference number":  "reference_no",
    "reference":         "reference_no",
    "ref no":            "reference_no",
    "ref":               "reference_no",
    "billing cycle":     "billing_cycle",
    "billingcycle":      "billing_cycle",
    "cycle":             "billing_cycle",
    "provider":          "provider_name",
    "provider name":     "provider_name",
    "providername":      "provider_name",
    "ntn":               "provider_ntn",
    "provider ntn":      "provider_ntn",
    "providerntn":       "provider_ntn",
    "active":            "is_active",
    "status":            "is_active",
}

_ACCT_REQUIRED_COLS = {"consumer_no"}

_ACCT_FIELD_LABELS: dict[str, str] = {
    "consumer_no":  "Consumer No.",
    "reference_no": "Reference No.",
    "billing_cycle": "Billing Cycle",
    "branch_code":  "Branch Code",
    "provider_name": "Provider",
    "provider_ntn":  "Provider NTN",
    "is_active":    "Active",
}


def _acct_norm(s: Any) -> str:
    return str(s or "").strip().lower()


def _acct_norm_cycle(s: Any) -> str:
    v = str(s or "").strip().upper()
    if v in ("BIMONTHLY", "BI-MONTHLY", "BI MONTHLY", "BIMONTH", "2"):
        return "BIMONTHLY"
    if v in ("QUARTERLY", "QUARTER", "Q", "3"):
        return "QUARTERLY"
    return "MONTHLY"


def _acct_parse_is_active(v: Any) -> bool:
    if isinstance(v, bool):
        return v
    return str(v).strip().lower() in ("true", "1", "yes", "active", "y")


def _acct_str_or_none(v: Any) -> str | None:
    s = str(v).strip() if v is not None else ""
    return s or None


# ---------------------------------------------------------------------------
# Bulk-upload endpoints
# ---------------------------------------------------------------------------

@router.post(
    "/bulk-upload/preview",
    response_model=AcctBulkPreviewResponse,
    summary="Parse an Excel file and classify each account row — writes nothing to the DB",
)
async def bulk_upload_accounts_preview(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> AcctBulkPreviewResponse:
    """
    Read-only analysis endpoint.

    Accepts a .xlsx file, classifies every data row as:
      NEW            — (provider_id, consumer_no) not in DB, branch + provider resolve
      UPDATE         — pair exists, reference_no or billing_cycle differs
      NO_CHANGE      — pair exists, all fields match
      NEEDS_ATTENTION — missing consumer_no, branch_code not matched,
                        provider not matched by NTN or name,
                        duplicate pair within the file

    Matching logic:
      - Branch:   matched by branch_code (case-insensitive, trimmed)
      - Provider: matched by NTN column first; falls back to provider_name
                  (case-insensitive, trimmed)

    Nothing is written to the database.
    """
    if not (file.filename or "").lower().endswith(".xlsx"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Only .xlsx files are accepted.",
        )

    content = await file.read()
    if len(content) > _MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds the 10 MB limit ({len(content) // 1024} KB received).",
        )
    if not content.startswith(_XLSX_MAGIC):
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="File does not appear to be a valid .xlsx workbook.",
        )
    try:
        import openpyxl
        wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
        ws = wb.active
        all_rows = list(ws.iter_rows(values_only=True))
        wb.close()
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Could not read Excel file: {exc}",
        )

    if not all_rows:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The file appears to be empty.",
        )

    raw_headers = [str(h or "").strip() for h in all_rows[0]]
    col_index: dict[str, int] = {}
    for idx, h in enumerate(raw_headers):
        normalized = h.lower().rstrip(".:")
        internal = _ACCT_COL_MAP.get(normalized)
        if internal and internal not in col_index:
            col_index[internal] = idx

    missing_cols = _ACCT_REQUIRED_COLS - col_index.keys()
    if missing_cols:
        labels = [_ACCT_FIELD_LABELS.get(f, f) for f in sorted(missing_cols)]
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Required columns not found: {', '.join(labels)}. "
                   f"Check column headers match the expected names.",
        )

    has_provider_col = "provider_name" in col_index or "provider_ntn" in col_index
    if not has_provider_col:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No provider column found. Add a 'Provider' (name) or 'NTN' column.",
        )

    data_rows = all_rows[1:]

    from app.db.models.branch import Branch as _Branch
    # Build lookup tables
    branch_rows = db.execute(select(_Branch)).scalars().all()
    branch_by_code: dict[str, _Branch] = {_acct_norm(b.branch_code): b for b in branch_rows}

    provider_rows = db.execute(select(UtilityProvider)).scalars().all()
    provider_by_ntn:  dict[str, UtilityProvider] = {_acct_norm(p.ntn): p for p in provider_rows if p.ntn}
    provider_by_name: dict[str, UtilityProvider] = {_acct_norm(p.provider_name): p for p in provider_rows}
    # Abbreviation lookup: resolve e.g. "IESCO" → canonical provider_name → provider row.
    # Built at query time so it reflects the live provider_by_name dict (handles partial seeding).
    provider_by_abbrev: dict[str, UtilityProvider] = {}
    for abbrev, canonical in PROVIDER_ABBREVIATIONS.items():
        p = provider_by_name.get(_acct_norm(canonical))
        if p:
            provider_by_abbrev[abbrev] = p  # key already lowercase

    # All existing (provider_id, consumer_no) pairs for fast lookup
    existing_pairs_rows = db.execute(
        select(UtilityAccount.provider_id, UtilityAccount.consumer_no, UtilityAccount.account_id,
               UtilityAccount.reference_no, UtilityAccount.billing_cycle)
    ).all()
    existing_pairs: dict[tuple[int, str], UtilityAccount] = {}
    for row in existing_pairs_rows:
        existing_pairs[(row.provider_id, row.consumer_no.strip())] = row

    # First pass: build pair_key → row_nums for duplicate detection
    file_pair_keys: list[str | None] = []
    pair_key_to_rows: dict[str, list[int]] = {}
    for row_idx, row in enumerate(data_rows):
        def _cell_0(field: str) -> Any:
            idx = col_index.get(field)
            return row[idx] if idx is not None and idx < len(row) else None

        raw_ntn      = _cell_0("provider_ntn")
        raw_pname    = _cell_0("provider_name")
        raw_consumer = _cell_0("consumer_no")

        consumer_norm = _acct_norm(raw_consumer) if raw_consumer is not None else None
        # Provider key for duplicate detection: NTN → abbreviation → full name.
        # Resolve to provider_id when possible so the key is stable regardless of
        # how the user spelled the provider across different rows.
        _ntn_key = _acct_norm(raw_ntn) if raw_ntn else None
        _name_key = _acct_norm(raw_pname) if raw_pname else None
        _resolved_p = (
            provider_by_ntn.get(_ntn_key) if _ntn_key else None
        ) or (
            provider_by_abbrev.get(_name_key) if _name_key else None
        ) or (
            provider_by_name.get(_name_key) if _name_key else None
        )
        pkey = str(_resolved_p.provider_id) if _resolved_p else (_ntn_key or _name_key)
        pair_key = f"{pkey}::{consumer_norm}" if pkey and consumer_norm else None
        file_pair_keys.append(pair_key)
        if pair_key:
            rnum = row_idx + 2
            pair_key_to_rows.setdefault(pair_key, []).append(rnum)

    pair_key_freq: dict[str, int] = {k: len(rs) for k, rs in pair_key_to_rows.items()}

    result_rows: list[AcctBulkPreviewRow] = []

    for row_idx, row in enumerate(data_rows):
        row_num = row_idx + 2

        def _cell(field: str) -> Any:
            idx = col_index.get(field)
            return row[idx] if idx is not None and idx < len(row) else None

        raw_consumer  = _cell("consumer_no")
        raw_ref       = _cell("reference_no")
        raw_cycle     = _cell("billing_cycle")
        raw_bcode     = _cell("branch_code")
        raw_pname     = _cell("provider_name")
        raw_ntn       = _cell("provider_ntn")
        raw_active    = _cell("is_active")

        consumer_no  = _acct_str_or_none(raw_consumer)
        reference_no = _acct_str_or_none(raw_ref)
        billing_cycle = _acct_norm_cycle(raw_cycle) if raw_cycle is not None else "MONTHLY"
        branch_code  = _acct_norm(raw_bcode) if raw_bcode else None
        provider_name_raw = _acct_str_or_none(raw_pname)
        provider_ntn_raw  = _acct_str_or_none(raw_ntn)
        is_active = _acct_parse_is_active(raw_active) if raw_active is not None else True

        issues: list[AcctBulkIssue] = []

        # Required: consumer_no
        if not consumer_no:
            issues.append(AcctBulkIssue(type="MISSING_FIELD", message="Consumer No. is required"))

        # Pair key for this row (for duplicate detection)
        pair_key = file_pair_keys[row_idx]

        # Duplicate within file
        if pair_key and pair_key_freq.get(pair_key, 0) > 1:
            other_rows = [r for r in pair_key_to_rows.get(pair_key, []) if r != row_num]
            if len(other_rows) == 1:
                loc = f"row {other_rows[0]}"
            else:
                loc = "rows " + ", ".join(str(r) for r in other_rows[:4])
            issues.append(AcctBulkIssue(
                type="DUPLICATE_IN_FILE",
                message=f"This (Provider + Consumer No.) combination also appears in {loc} of this file — each pair must be unique",
            ))

        # Branch lookup
        branch_id: int | None = None
        if branch_code:
            matched_branch = branch_by_code.get(branch_code)
            if matched_branch:
                branch_id = matched_branch.branch_id
            else:
                issues.append(AcctBulkIssue(
                    type="BRANCH_NOT_FOUND",
                    message=f"Branch code '{raw_bcode}' doesn't match any branch in the system",
                ))
        elif "branch_code" in col_index:
            issues.append(AcctBulkIssue(type="MISSING_FIELD", message="Branch Code is required"))

        # Provider lookup: NTN → abbreviation → full name
        provider_id: int | None = None
        matched_provider: UtilityProvider | None = None
        if provider_ntn_raw:
            matched_provider = provider_by_ntn.get(_acct_norm(provider_ntn_raw))
        if matched_provider is None and provider_name_raw:
            matched_provider = provider_by_abbrev.get(_acct_norm(provider_name_raw))
        if matched_provider is None and provider_name_raw:
            matched_provider = provider_by_name.get(_acct_norm(provider_name_raw))
        if matched_provider:
            provider_id = matched_provider.provider_id
        else:
            lookup_hint = provider_ntn_raw or provider_name_raw or "—"
            issues.append(AcctBulkIssue(
                type="PROVIDER_NOT_FOUND",
                message=f"Provider '{lookup_hint}' not found — select the correct one below",
                resolution="provider_id",
            ))

        # Look up existing DB record
        db_values: dict | None = None
        db_account_id: int | None = None
        diff: list[AcctBulkDiffField] | None = None
        db_row = None
        if provider_id and consumer_no:
            db_row = existing_pairs.get((provider_id, consumer_no.strip()))
            if db_row:
                db_account_id = db_row.account_id
                db_values = {
                    "reference_no":  db_row.reference_no,
                    "billing_cycle": db_row.billing_cycle.value,
                }

        # Classify
        if issues:
            state: Literal["NEW", "UPDATE", "NO_CHANGE", "NEEDS_ATTENTION"] = "NEEDS_ATTENTION"
        elif db_row is None:
            state = "NEW"
        else:
            cmp_pairs = [
                ("reference_no",  "Reference No.", reference_no,  db_row.reference_no),
                ("billing_cycle", "Billing Cycle", billing_cycle, db_row.billing_cycle.value),
            ]
            diff = [
                AcctBulkDiffField(field=f, label=lbl, excel_value=ev, db_value=dv)
                for f, lbl, ev, dv in cmp_pairs
                if ev != dv
            ]
            state = "UPDATE" if diff else "NO_CHANGE"

        result_rows.append(AcctBulkPreviewRow(
            row_num=row_num,
            state=state,
            consumer_no=consumer_no,
            reference_no=reference_no,
            billing_cycle=billing_cycle,
            branch_code=branch_code or (raw_bcode and _acct_str_or_none(raw_bcode)),
            provider_name=provider_name_raw or (matched_provider.provider_name if matched_provider else None),
            provider_ntn=provider_ntn_raw,
            branch_id=branch_id,
            provider_id=provider_id,
            db_account_id=db_account_id,
            db_values=db_values,
            diff=diff if diff else None,
            issues=issues if issues else None,
            pair_key=pair_key,
        ))

    summary = AcctBulkPreviewSummary(
        new_count=sum(1 for r in result_rows if r.state == "NEW"),
        update_count=sum(1 for r in result_rows if r.state == "UPDATE"),
        no_change_count=sum(1 for r in result_rows if r.state == "NO_CHANGE"),
        needs_attention_count=sum(1 for r in result_rows if r.state == "NEEDS_ATTENTION"),
    )
    return AcctBulkPreviewResponse(rows=result_rows, summary=summary)


@router.post(
    "/bulk-upload/commit",
    response_model=AcctBulkCommitReport,
    summary="Write confirmed bulk-upload account rows — single atomic transaction",
)
def bulk_upload_accounts_commit(
    body: AcctBulkCommitRequest,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_admin_or_above),
) -> AcctBulkCommitReport:
    """
    Write path for bulk account imports.  All rows are committed in a single
    database transaction — either every row succeeds or nothing is written.

    UPDATE rows go through the same field-level path as a manual edit:
    each changed field writes a row to utility_account_change (not a raw UPDATE
    that would bypass field history).

    Audit-log entries are tagged with ``_source: bulk_import``.
    """
    if not body.rows:
        return AcctBulkCommitReport(created_count=0, updated_count=0, errors=[])

    errors: list[str] = []
    created = 0
    updated = 0

    try:
        for row in body.rows:
            try:
                cycle = BillingCycle(row.billing_cycle)
            except ValueError:
                cycle = BillingCycle.MONTHLY

            if row.action == "CREATE":
                existing = db.scalar(
                    select(UtilityAccount).where(
                        UtilityAccount.provider_id == row.provider_id,
                        UtilityAccount.consumer_no == row.consumer_no,
                    )
                )
                if existing:
                    errors.append(
                        f"Row for Consumer No. '{row.consumer_no}': already exists "
                        f"(may have been created between preview and import)."
                    )
                    continue

                acct = UtilityAccount(
                    branch_id=row.branch_id,
                    provider_id=row.provider_id,
                    consumer_no=row.consumer_no,
                    reference_no=row.reference_no,
                    billing_cycle=cycle,
                    is_active=row.is_active,
                )
                db.add(acct)
                db.flush()
                write_audit(
                    db,
                    actor_id=admin.user_id,
                    action="ACCOUNT_BULK_CREATE",
                    entity_type="utility_account",
                    entity_id=acct.account_id,
                    before=None,
                    after={
                        "branch_id":    acct.branch_id,
                        "provider_id":  acct.provider_id,
                        "consumer_no":  acct.consumer_no,
                        "reference_no": acct.reference_no,
                        "billing_cycle": acct.billing_cycle.value,
                        "is_active":    acct.is_active,
                        "_source":      "bulk_import",
                    },
                )
                created += 1

            elif row.action == "UPDATE":
                if row.account_id is None:
                    errors.append(
                        f"Row for Consumer No. '{row.consumer_no}': UPDATE action is missing account_id."
                    )
                    continue

                acct = db.get(UtilityAccount, row.account_id)
                if acct is None:
                    errors.append(
                        f"Row for Consumer No. '{row.consumer_no}': "
                        f"account_id {row.account_id} not found in database."
                    )
                    continue

                before_snapshot = {
                    "reference_no":  acct.reference_no,
                    "billing_cycle": acct.billing_cycle.value,
                    "is_active":     acct.is_active,
                }

                # Write field-level history — same path as the manual update endpoint
                updatable = [
                    ("reference_no",  acct.reference_no,  row.reference_no),
                    ("billing_cycle", acct.billing_cycle, cycle),
                    ("is_active",     acct.is_active,     row.is_active),
                ]
                for field_name, old_val, new_val in updatable:
                    if _to_str(old_val) == _to_str(new_val):
                        continue
                    db.add(UtilityAccountChange(
                        account_id=acct.account_id,
                        field_name=field_name,
                        old_value=_to_str(old_val),
                        new_value=_to_str(new_val),
                        changed_by=admin.user_id,
                    ))
                    setattr(acct, field_name, new_val)

                write_audit(
                    db,
                    actor_id=admin.user_id,
                    action="ACCOUNT_BULK_UPDATE",
                    entity_type="utility_account",
                    entity_id=acct.account_id,
                    before=before_snapshot,
                    after={
                        "reference_no":  acct.reference_no,
                        "billing_cycle": acct.billing_cycle.value if hasattr(acct.billing_cycle, "value") else str(acct.billing_cycle),
                        "is_active":     acct.is_active,
                        "_source":       "bulk_import",
                    },
                )
                updated += 1

        if errors:
            db.rollback()
            return AcctBulkCommitReport(created_count=0, updated_count=0, errors=errors)

        db.commit()

    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Import failed — all changes rolled back: {exc}",
        )

    return AcctBulkCommitReport(created_count=created, updated_count=updated, errors=[])


@router.get("/{account_id}/scrape-history", response_model=list[ScrapeHistoryItem])
def get_account_scrape_history(
    account_id: int,
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> list[ScrapeHistoryItem]:
    """
    Return the last 3 scrape jobs for one account with their latest attempt info.
    Used by the Accounts page to populate the scrape health hover tooltip.

    Uses exactly 2 queries regardless of how many jobs exist:
      1. Fetch up to 3 most-recent jobs.
      2. For each job, fetch the single latest attempt via a grouped subquery.
    No N+1 pattern.
    """
    acct = db.get(UtilityAccount, account_id)
    if acct is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Account {account_id} not found",
        )
    if _region_scope is not None:
        branch = db.get(Branch, acct.branch_id)
        area = db.get(Area, branch.area_id) if branch else None
        if area is None or area.region_id != _region_scope:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                                detail=f"Account {account_id} not found")

    jobs = db.scalars(
        select(ScrapeJob)
        .where(ScrapeJob.account_id == account_id)
        .order_by(ScrapeJob.job_id.desc())
        .limit(3)
    ).all()

    if not jobs:
        return []

    job_ids = [j.job_id for j in jobs]

    # Find the highest attempt_no per job, then join back to get the full row.
    latest_attempt_sq = (
        select(
            ScrapeAttempt.job_id,
            func.max(ScrapeAttempt.attempt_no).label("max_no"),
        )
        .where(ScrapeAttempt.job_id.in_(job_ids))
        .group_by(ScrapeAttempt.job_id)
        .subquery()
    )

    attempts = db.scalars(
        select(ScrapeAttempt).join(
            latest_attempt_sq,
            (ScrapeAttempt.job_id == latest_attempt_sq.c.job_id)
            & (ScrapeAttempt.attempt_no == latest_attempt_sq.c.max_no),
        )
    ).all()

    attempt_map = {a.job_id: a for a in attempts}

    return [
        ScrapeHistoryItem(
            job_id=j.job_id,
            status=j.status.value,
            last_error=j.last_error,
            attempt_count=j.attempt_count,
            scheduled_for=j.scheduled_for,
            started_at=attempt_map[j.job_id].started_at if j.job_id in attempt_map else None,
            finished_at=attempt_map[j.job_id].finished_at if j.job_id in attempt_map else None,
            attempt_status=attempt_map[j.job_id].status.value if j.job_id in attempt_map else None,
        )
        for j in jobs
    ]
