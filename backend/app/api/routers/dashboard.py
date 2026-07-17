"""
Dashboard aggregation API.

All endpoints are read-only and accept an optional ?area_id= query parameter
to scope results to a single area in the bank's organisational hierarchy.

Endpoints
---------
GET /dashboard/summary          KPI totals (bill counts, amounts, units)
GET /dashboard/expenditure      Monthly trend data for the line chart
GET /dashboard/branches         Per-branch bill summary for the branch cards
GET /dashboard/upcoming-dues    Bills due soon with UNPAID or OVERDUE status
GET /dashboard/recent-jobs      Most-recent scrape jobs with account/branch info

All endpoints require a valid JWT (Bearer token).
"""
from datetime import date, timedelta
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import and_, case, distinct, func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db, get_region_scope
from app.db.models.bill import Bill, BillStatus, BillStatusHistory
from app.db.models.branch import Area, Branch
from app.db.models.scraping import ScrapeJob, ScrapeJobStatus
from app.db.models.system import AdminUser
from app.db.models.utility import UtilityAccount, UtilityProvider

router = APIRouter(tags=["dashboard"])


# ---------------------------------------------------------------------------
# Shared helper — latest status subquery (same pattern as bills.py)
# ---------------------------------------------------------------------------

def _latest_status_sq():
    """Subquery: one row per bill_id holding the max (most recent) status_id."""
    return (
        select(
            BillStatusHistory.bill_id,
            func.max(BillStatusHistory.status_id).label("max_status_id"),
        )
        .group_by(BillStatusHistory.bill_id)
        .subquery()
    )


def _area_filter(query, area_id: int | None, region_id: int | None = None,
                 area_ids: list[int] | None = None, region_ids: list[int] | None = None):
    """
    Apply optional area / region WHERE clauses.
    List params (area_ids, region_ids) take precedence over single values.
    Assumes Area is already joined in the query.
    """
    if area_ids:
        query = query.where(Area.area_id.in_(area_ids))
    elif area_id is not None:
        query = query.where(Area.area_id == area_id)
    if region_ids:
        query = query.where(Area.region_id.in_(region_ids))
    elif region_id is not None:
        query = query.where(Area.region_id == region_id)
    return query


# ---------------------------------------------------------------------------
# Response schemas
# ---------------------------------------------------------------------------

class DashboardSummary(BaseModel):
    total_bills:          int
    overdue_count:        int
    unpaid_count:         int
    paid_count:           int
    total_amount:         Decimal   # sum of amount_payable across all bills
    overdue_amount:       Decimal
    unpaid_amount:        Decimal
    due_week_count:       int       # UNPAID bills falling due within the next 7 days
    due_week_amount:      Decimal
    overdue_units:        Decimal
    unpaid_units:         Decimal
    total_current_expense: Decimal  # sum of bill.current_expense (may be null in DB)
    total_gst:            Decimal
    total_tax:            Decimal
    total_arrears:        Decimal
    total_units:          Decimal


class ExpenditurePoint(BaseModel):
    year:        int
    month:       int
    amount_due:  Decimal  # sum of amount_payable for bills in that period
    amount_paid: Decimal  # sum of amount_payable for PAID bills in that period


class BranchSummaryOut(BaseModel):
    branch_id:     int
    branch_name:   str
    area_name:     str
    account_count: int
    total_bills:   int
    paid_count:    int
    unpaid_count:  int
    overdue_count: int
    total_amount:  Decimal
    paid_pct:      float   # 0–100, convenience for the progress bar


class UpcomingDueItem(BaseModel):
    bill_id:     int
    branch_name: str
    consumer_no: str
    provider_name: str
    due_date:    date
    amount_payable: Decimal
    current_status: str


class RecentJobItem(BaseModel):
    job_id:       int
    account_id:   int
    consumer_no:  str
    branch_name:  str
    provider_name: str
    status:       str
    updated_at:   str   # ISO string — easier to parse in JS


class TopExposureItem(BaseModel):
    branch_id:     int
    branch_name:   str
    total_expense: Decimal  # SUM(current_expense) on UNPAID/OVERDUE bills
    total_arrears: Decimal  # SUM(arrears) on UNPAID/OVERDUE bills
    overdue_count: int      # count of OVERDUE bills for this branch


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("/summary", response_model=DashboardSummary)
def get_summary(
    area_id:    int | None = Query(default=None, description="Scope to one area"),
    region_id:  int | None = Query(default=None, description="Scope to one region"),
    region_ids: list[int]  = Query(default=[]),
    area_ids:   list[int]  = Query(default=[]),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> DashboardSummary:
    """
    Single-row KPI aggregation across all bills in the given area (or all areas).

    Bill counts are split by current status (OVERDUE / UNPAID / PAID).
    Bills with no status history row contribute to total_bills and total_amount
    but are not counted in any status bucket.
    """
    latest_sq = _latest_status_sq()
    today = date.today()
    week_end = today + timedelta(days=7)

    row = db.execute(
        _area_filter(
            select(
                func.count(Bill.bill_id).label("total_bills"),
                func.coalesce(func.sum(
                    case((BillStatusHistory.status == BillStatus.OVERDUE, 1), else_=0)
                ), 0).label("overdue_count"),
                func.coalesce(func.sum(
                    case((BillStatusHistory.status == BillStatus.UNPAID, 1), else_=0)
                ), 0).label("unpaid_count"),
                func.coalesce(func.sum(
                    case((BillStatusHistory.status == BillStatus.PAID, 1), else_=0)
                ), 0).label("paid_count"),
                func.coalesce(func.sum(Bill.amount_payable), 0).label("total_amount"),
                func.coalesce(func.sum(
                    case((BillStatusHistory.status == BillStatus.OVERDUE, Bill.amount_payable), else_=0)
                ), 0).label("overdue_amount"),
                func.coalesce(func.sum(
                    case((BillStatusHistory.status == BillStatus.UNPAID, Bill.amount_payable), else_=0)
                ), 0).label("unpaid_amount"),
                func.coalesce(func.sum(
                    case((and_(BillStatusHistory.status == BillStatus.UNPAID,
                              Bill.due_date >= today, Bill.due_date <= week_end), 1), else_=0)
                ), 0).label("due_week_count"),
                func.coalesce(func.sum(
                    case((and_(BillStatusHistory.status == BillStatus.UNPAID,
                              Bill.due_date >= today, Bill.due_date <= week_end), Bill.amount_payable), else_=0)
                ), 0).label("due_week_amount"),
                func.coalesce(func.sum(
                    case((BillStatusHistory.status == BillStatus.OVERDUE,
                          func.coalesce(Bill.units_consumed, 0)), else_=0)
                ), 0).label("overdue_units"),
                func.coalesce(func.sum(
                    case((BillStatusHistory.status == BillStatus.UNPAID,
                          func.coalesce(Bill.units_consumed, 0)), else_=0)
                ), 0).label("unpaid_units"),
                func.coalesce(func.sum(Bill.current_expense), 0).label("total_current_expense"),
                func.coalesce(func.sum(Bill.gst_amount), 0).label("total_gst"),
                func.coalesce(func.sum(Bill.income_tax_amount), 0).label("total_tax"),
                func.coalesce(func.sum(Bill.arrears), 0).label("total_arrears"),
                func.coalesce(func.sum(Bill.units_consumed), 0).label("total_units"),
            )
            .join(UtilityAccount, Bill.account_id == UtilityAccount.account_id)
            .join(Branch, UtilityAccount.branch_id == Branch.branch_id)
            .join(Area, Branch.area_id == Area.area_id)
            .outerjoin(latest_sq, Bill.bill_id == latest_sq.c.bill_id)
            .outerjoin(BillStatusHistory, BillStatusHistory.status_id == latest_sq.c.max_status_id),
            area_id,
            region_id=region_id,
            area_ids=area_ids,
            region_ids=[_region_scope] if _region_scope is not None else region_ids,
        )
    ).one()

    return DashboardSummary(
        total_bills=row.total_bills or 0,
        overdue_count=int(row.overdue_count or 0),
        unpaid_count=int(row.unpaid_count or 0),
        paid_count=int(row.paid_count or 0),
        total_amount=row.total_amount or Decimal(0),
        overdue_amount=row.overdue_amount or Decimal(0),
        unpaid_amount=row.unpaid_amount or Decimal(0),
        due_week_count=int(row.due_week_count or 0),
        due_week_amount=row.due_week_amount or Decimal(0),
        overdue_units=row.overdue_units or Decimal(0),
        unpaid_units=row.unpaid_units or Decimal(0),
        total_current_expense=row.total_current_expense or Decimal(0),
        total_gst=row.total_gst or Decimal(0),
        total_tax=row.total_tax or Decimal(0),
        total_arrears=row.total_arrears or Decimal(0),
        total_units=row.total_units or Decimal(0),
    )


@router.get("/expenditure", response_model=list[ExpenditurePoint])
def get_expenditure(
    area_id:    int | None = Query(default=None),
    region_id:  int | None = Query(default=None),
    region_ids: list[int]  = Query(default=[]),
    area_ids:   list[int]  = Query(default=[]),
    months:     int        = Query(default=6, ge=1, le=24, description="How many months back"),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> list[ExpenditurePoint]:
    """
    Monthly bill totals for the last `months` billing periods.

    Returns one ExpenditurePoint per period, with zeros for months that have
    no bills — so the frontend chart always gets a complete, gapless series.
    """
    # Compute the (year, month) pairs we want, oldest first.
    today = date.today()
    y, m = today.year, today.month
    periods: list[tuple[int, int]] = []
    for _ in range(months):
        periods.append((y, m))
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    periods.reverse()

    # Single query: group bills by billing_year/billing_month, sum amounts.
    period_filter = or_(*[
        and_(Bill.billing_year == py, Bill.billing_month == pm)
        for py, pm in periods
    ])

    latest_sq = _latest_status_sq()

    rows = db.execute(
        _area_filter(
            select(
                Bill.billing_year,
                Bill.billing_month,
                func.coalesce(func.sum(Bill.amount_payable), 0).label("amount_due"),
                func.coalesce(func.sum(
                    case((BillStatusHistory.status == BillStatus.PAID, Bill.amount_payable), else_=0)
                ), 0).label("amount_paid"),
            )
            .join(UtilityAccount, Bill.account_id == UtilityAccount.account_id)
            .join(Branch, UtilityAccount.branch_id == Branch.branch_id)
            .join(Area, Branch.area_id == Area.area_id)
            .outerjoin(latest_sq, Bill.bill_id == latest_sq.c.bill_id)
            .outerjoin(BillStatusHistory, BillStatusHistory.status_id == latest_sq.c.max_status_id)
            .where(period_filter)
            .group_by(Bill.billing_year, Bill.billing_month)
            .order_by(Bill.billing_year, Bill.billing_month),
            area_id,
            region_id=region_id,
            area_ids=area_ids,
            region_ids=[_region_scope] if _region_scope is not None else region_ids,
        )
    ).all()

    # Index results by (year, month) so we can fill zeros for empty periods.
    data_map = {(r.billing_year, r.billing_month): r for r in rows}

    return [
        ExpenditurePoint(
            year=py,
            month=pm,
            amount_due=data_map[(py, pm)].amount_due if (py, pm) in data_map else Decimal(0),
            amount_paid=data_map[(py, pm)].amount_paid if (py, pm) in data_map else Decimal(0),
        )
        for py, pm in periods
    ]


@router.get("/branches", response_model=list[BranchSummaryOut])
def get_branches(
    area_id:    int | None = Query(default=None),
    region_id:  int | None = Query(default=None),
    region_ids: list[int]  = Query(default=[]),
    area_ids:   list[int]  = Query(default=[]),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> list[BranchSummaryOut]:
    """
    Per-branch bill counts and total amount payable.

    Uses outer joins so branches with no accounts or no bills still appear
    with zero counts.  Only active branches are included.
    """
    latest_sq = _latest_status_sq()

    rows = db.execute(
        _area_filter(
            select(
                Branch.branch_id,
                Branch.branch_name,
                Area.area_name,
                func.count(distinct(UtilityAccount.account_id)).label("account_count"),
                func.count(Bill.bill_id).label("total_bills"),
                func.coalesce(func.sum(
                    case((BillStatusHistory.status == BillStatus.PAID, 1), else_=0)
                ), 0).label("paid_count"),
                func.coalesce(func.sum(
                    case((BillStatusHistory.status == BillStatus.UNPAID, 1), else_=0)
                ), 0).label("unpaid_count"),
                func.coalesce(func.sum(
                    case((BillStatusHistory.status == BillStatus.OVERDUE, 1), else_=0)
                ), 0).label("overdue_count"),
                func.coalesce(func.sum(Bill.amount_payable), 0).label("total_amount"),
            )
            .join(Area, Branch.area_id == Area.area_id)
            .outerjoin(UtilityAccount, Branch.branch_id == UtilityAccount.branch_id)
            .outerjoin(Bill, UtilityAccount.account_id == Bill.account_id)
            .outerjoin(latest_sq, Bill.bill_id == latest_sq.c.bill_id)
            .outerjoin(BillStatusHistory, BillStatusHistory.status_id == latest_sq.c.max_status_id)
            .where(Branch.is_active == True)  # noqa: E712
            .group_by(Branch.branch_id, Branch.branch_name, Area.area_name)
            .order_by(Branch.branch_name),
            area_id,
            region_id=region_id,
            area_ids=area_ids,
            region_ids=[_region_scope] if _region_scope is not None else region_ids,
        )
    ).all()

    result = []
    for r in rows:
        total = int(r.total_bills or 0)
        paid  = int(r.paid_count or 0)
        result.append(BranchSummaryOut(
            branch_id=r.branch_id,
            branch_name=r.branch_name,
            area_name=r.area_name,
            account_count=int(r.account_count or 0),
            total_bills=total,
            paid_count=paid,
            unpaid_count=int(r.unpaid_count or 0),
            overdue_count=int(r.overdue_count or 0),
            total_amount=r.total_amount or Decimal(0),
            paid_pct=round(paid / total * 100, 1) if total > 0 else 0.0,
        ))
    return result


@router.get("/upcoming-dues", response_model=list[UpcomingDueItem])
def get_upcoming_dues(
    area_id:    int | None = Query(default=None),
    region_id:  int | None = Query(default=None),
    region_ids: list[int]  = Query(default=[]),
    area_ids:   list[int]  = Query(default=[]),
    limit:      int        = Query(default=8, ge=1, le=50),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> list[UpcomingDueItem]:
    """
    UNPAID bills ordered by due_date ascending (closest due date first).

    Returns the `limit` most imminent bills — intended for the "Upcoming Dues"
    right-panel widget.
    """
    latest_sq = _latest_status_sq()

    rows = db.execute(
        _area_filter(
            select(Bill, Branch, UtilityAccount, UtilityProvider, BillStatusHistory)
            .join(UtilityAccount, Bill.account_id == UtilityAccount.account_id)
            .join(Branch, UtilityAccount.branch_id == Branch.branch_id)
            .join(Area, Branch.area_id == Area.area_id)
            .join(UtilityProvider, UtilityAccount.provider_id == UtilityProvider.provider_id)
            .outerjoin(latest_sq, Bill.bill_id == latest_sq.c.bill_id)
            .outerjoin(BillStatusHistory, BillStatusHistory.status_id == latest_sq.c.max_status_id)
            .where(BillStatusHistory.status == BillStatus.UNPAID)
            .order_by(Bill.due_date.asc())
            .limit(limit),
            area_id,
            region_id=region_id,
            area_ids=area_ids,
            region_ids=[_region_scope] if _region_scope is not None else region_ids,
        )
    ).all()

    return [
        UpcomingDueItem(
            bill_id=b.bill_id,
            branch_name=br.branch_name,
            consumer_no=acct.consumer_no,
            provider_name=p.provider_name,
            due_date=b.due_date,
            amount_payable=b.amount_payable,
            current_status=h.status.value,
        )
        for b, br, acct, p, h in rows
    ]


@router.get("/recent-jobs", response_model=list[RecentJobItem])
def get_recent_jobs(
    area_id:    int | None = Query(default=None),
    region_id:  int | None = Query(default=None),
    region_ids: list[int]  = Query(default=[]),
    area_ids:   list[int]  = Query(default=[]),
    limit:      int        = Query(default=8, ge=1, le=50),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> list[RecentJobItem]:
    """
    Most-recently-updated scrape jobs with account, branch, and provider info.

    Intended for the "Recent Scraping" right-panel widget.
    """
    rows = db.execute(
        _area_filter(
            select(ScrapeJob, UtilityAccount, Branch, UtilityProvider)
            .join(UtilityAccount, ScrapeJob.account_id == UtilityAccount.account_id)
            .join(Branch, UtilityAccount.branch_id == Branch.branch_id)
            .join(Area, Branch.area_id == Area.area_id)
            .join(UtilityProvider, ScrapeJob.provider_id == UtilityProvider.provider_id)
            .order_by(ScrapeJob.updated_at.desc())
            .limit(limit),
            area_id,
            region_id=region_id,
            area_ids=area_ids,
            region_ids=[_region_scope] if _region_scope is not None else region_ids,
        )
    ).all()

    return [
        RecentJobItem(
            job_id=j.job_id,
            account_id=j.account_id,
            consumer_no=acct.consumer_no,
            branch_name=br.branch_name,
            provider_name=p.provider_name,
            status=j.status.value,
            updated_at=j.updated_at.isoformat(),
        )
        for j, acct, br, p in rows
    ]


@router.get("/top-exposure", response_model=list[TopExposureItem])
def get_top_exposure(
    area_id:    int | None = Query(default=None, description="Scope to one area"),
    region_id:  int | None = Query(default=None, description="Scope to one region"),
    region_ids: list[int]  = Query(default=[]),
    area_ids:   list[int]  = Query(default=[]),
    limit:      int        = Query(default=5, ge=1, le=20),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> list[TopExposureItem]:
    """
    Top branches by current financial exposure (current_expense + arrears),
    scoped to UNPAID and OVERDUE bills only.

    Scope rationale: paid bills are already settled — their current_expense and
    arrears are no longer outstanding obligations. Including only UNPAID + OVERDUE
    bills gives the most actionable picture of which branches carry the highest
    unresolved financial exposure, which is what a dashboard widget should surface.

    All aggregation — expense sum, arrears sum, overdue count — is computed in a
    single grouped SQL query. No N+1.
    """
    latest_sq = _latest_status_sq()

    expense_expr = func.coalesce(func.sum(Bill.current_expense), Decimal(0))
    arrears_expr = func.coalesce(func.sum(Bill.arrears), Decimal(0))

    rows = db.execute(
        _area_filter(
            select(
                Branch.branch_id,
                Branch.branch_name,
                expense_expr.label("total_expense"),
                arrears_expr.label("total_arrears"),
                func.coalesce(func.sum(
                    case((BillStatusHistory.status == BillStatus.OVERDUE, 1), else_=0)
                ), 0).label("overdue_count"),
            )
            .select_from(Bill)
            .join(UtilityAccount, Bill.account_id == UtilityAccount.account_id)
            .join(Branch, UtilityAccount.branch_id == Branch.branch_id)
            .join(Area, Branch.area_id == Area.area_id)
            .join(latest_sq, Bill.bill_id == latest_sq.c.bill_id)
            .join(BillStatusHistory, BillStatusHistory.status_id == latest_sq.c.max_status_id)
            .where(BillStatusHistory.status.in_([BillStatus.UNPAID, BillStatus.OVERDUE]))
            .group_by(Branch.branch_id, Branch.branch_name)
            .order_by((expense_expr + arrears_expr).desc())
            .limit(limit),
            area_id,
            region_id=region_id,
            area_ids=area_ids,
            region_ids=[_region_scope] if _region_scope is not None else region_ids,
        )
    ).all()

    return [
        TopExposureItem(
            branch_id=r.branch_id,
            branch_name=r.branch_name,
            total_expense=r.total_expense or Decimal(0),
            total_arrears=r.total_arrears or Decimal(0),
            overdue_count=int(r.overdue_count or 0),
        )
        for r in rows
    ]
