"""
Utility Accounts API.

Covers all lifecycle operations on utility accounts:
listing with filters + pagination, viewing detail, updating fields, browsing
bills, and inspecting scrape health history.

All endpoints require a valid JWT (Bearer token).
"""
from datetime import datetime, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import exists, func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db
from app.core.audit import write_audit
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
    is_active:             bool | None         = Query(default=None, description="Filter by active status"),
    billing_cycle:         BillingCycle | None = Query(default=None, description="Filter by billing cycle"),
    scrape_health:         str | None          = Query(default=None, description="NEVER / SUCCESS / FAILED / RETRYING / RUNNING"),
    has_bills:             bool | None         = Query(default=None, description="True = has bills, False = no bills yet"),
    recently_changed_days: int | None          = Query(default=None, ge=1, le=365, description="Accounts with a field change in the last N days"),
    search:                str | None          = Query(default=None, max_length=100, description="consumer_no or reference_no substring"),
    sort_by:               str                 = Query(default="branch_name"),
    sort_dir:              str                 = Query(default="asc", pattern="^(asc|desc)$"),
    limit:                 int                 = Query(default=50, ge=1, le=200),
    offset:                int                 = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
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

    if branch_id is not None:
        where.append(UtilityAccount.branch_id == branch_id)
    if provider_id is not None:
        where.append(UtilityAccount.provider_id == provider_id)
    if is_active is not None:
        where.append(UtilityAccount.is_active == is_active)
    if billing_cycle is not None:
        where.append(UtilityAccount.billing_cycle == billing_cycle)
    if search:
        term = f"%{search}%"
        where.append(or_(
            UtilityAccount.consumer_no.ilike(term),
            UtilityAccount.reference_no.ilike(term),
        ))

    # Scrape health filter works against the outer-joined ScrapeJob.
    # NEVER means no scrape_job row exists at all (job_id is NULL after outer-join).
    # RUNNING collapses PENDING and RUNNING so callers don't need to know both values.
    if scrape_health is not None:
        if scrape_health == "NEVER":
            where.append(ScrapeJob.job_id.is_(None))
        elif scrape_health == "RUNNING":
            where.append(ScrapeJob.status.in_(
                [ScrapeJobStatus.PENDING, ScrapeJobStatus.RUNNING]
            ))
        else:
            try:
                where.append(ScrapeJob.status == ScrapeJobStatus[scrape_health])
            except KeyError:
                pass  # unknown value — treat as no filter

    # has_bills: True = at least one bill; False = bill_sq gives NULL or 0.
    if has_bills is True:
        where.append(bill_sq.c.bill_count > 0)
    elif has_bills is False:
        where.append(
            (bill_sq.c.bill_count.is_(None)) | (bill_sq.c.bill_count == 0)
        )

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
) -> AccountDetail:
    """Return full detail for one utility account. Returns 404 if it doesn't exist."""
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
) -> list[BillSummary]:
    """
    Return all bills for a utility account, most recent first.
    Returns 404 if the account doesn't exist.
    """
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


@router.get("/{account_id}/scrape-history", response_model=list[ScrapeHistoryItem])
def get_account_scrape_history(
    account_id: int,
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> list[ScrapeHistoryItem]:
    """
    Return the last 3 scrape jobs for one account with their latest attempt info.
    Used by the Accounts page to populate the scrape health hover tooltip.

    Uses exactly 2 queries regardless of how many jobs exist:
      1. Fetch up to 3 most-recent jobs.
      2. For each job, fetch the single latest attempt via a grouped subquery.
    No N+1 pattern.
    """
    if db.get(UtilityAccount, account_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Account {account_id} not found",
        )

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
