"""
Branches API — CRUD for bank branches.

All endpoints require a valid JWT (Bearer token).
"""
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db
from app.core.audit import write_audit
from app.db.models.bill import Bill, BillStatus, BillStatusHistory
from app.db.models.branch import Area, BankingType, Branch, Region
from app.db.models.geography import City, District, Division, Province, Tehsil
from app.db.models.system import AdminUser
from app.db.models.utility import UtilityAccount

router = APIRouter(tags=["branches"])


# ---------------------------------------------------------------------------
# Response / request schemas
# ---------------------------------------------------------------------------

class BranchSummary(BaseModel):
    """Lightweight branch info returned by the list endpoint."""
    branch_id: int
    branch_code: str
    branch_name: str
    banking_type: str
    is_active: bool
    area_id: int
    area_name: str
    region_id: int
    region_desc: str
    created_at: datetime
    account_count: int
    overdue_count: int


class BranchDetail(BaseModel):
    """Full branch info including the complete geography chain."""
    branch_id: int
    branch_code: str
    branch_name: str
    address: str | None
    bank_group: str | None
    banking_type: str
    is_active: bool
    created_at: datetime
    updated_at: datetime
    # area / region
    area_id: int
    area_name: str
    region_id: int
    region_desc: str
    # city → tehsil → district → division → province
    city_id: int
    city_name: str
    tehsil_id: int
    tehsil_name: str
    district_id: int
    district_name: str
    division_id: int
    division_name: str
    province_id: int
    province_name: str


class BranchUpdate(BaseModel):
    """Fields the caller may change on a branch. Omit a field to leave it unchanged."""
    branch_name: str | None = None
    address: str | None = None
    is_active: bool | None = None


# ---------------------------------------------------------------------------
# Internal helper
# ---------------------------------------------------------------------------

def _get_branch_detail(db: Session, branch_id: int) -> BranchDetail:
    """
    Fetch a single branch with its full geography chain in one SQL query.
    Raises HTTP 404 if the branch does not exist.
    """
    row = db.execute(
        select(Branch, Area, Region, City, Tehsil, District, Division, Province)
        .join(Area,     Branch.area_id    == Area.area_id)
        .join(Region,   Area.region_id    == Region.region_id)
        .join(City,     Branch.city_id    == City.city_id)
        .join(Tehsil,   City.tehsil_id    == Tehsil.tehsil_id)
        .join(District, Tehsil.district_id == District.district_id)
        .join(Division, District.division_id == Division.division_id)
        .join(Province, Division.province_id == Province.province_id)
        .where(Branch.branch_id == branch_id)
    ).one_or_none()

    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail=f"Branch {branch_id} not found")

    b, area, region, city, tehsil, district, division, province = row
    return BranchDetail(
        branch_id=b.branch_id,
        branch_code=b.branch_code,
        branch_name=b.branch_name,
        address=b.address,
        bank_group=b.bank_group,
        banking_type=b.banking_type.value,
        is_active=b.is_active,
        created_at=b.created_at,
        updated_at=b.updated_at,
        area_id=area.area_id,
        area_name=area.area_name,
        region_id=region.region_id,
        region_desc=region.region_desc,
        city_id=city.city_id,
        city_name=city.city_name,
        tehsil_id=tehsil.tehsil_id,
        tehsil_name=tehsil.tehsil_name,
        district_id=district.district_id,
        district_name=district.district_name,
        division_id=division.division_id,
        division_name=division.division_name,
        province_id=province.province_id,
        province_name=province.province_name,
    )


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("/", response_model=list[BranchSummary])
def list_branches(
    is_active:    bool | None        = Query(default=None, description="Filter by active status"),
    region_id:    int | None         = Query(default=None, description="Filter by region"),
    area_id:      int | None         = Query(default=None, description="Filter by area"),
    banking_type: BankingType | None = Query(default=None, description="Filter by banking type (CONVENTIONAL or ISLAMIC)"),
    search:       str | None         = Query(default=None, description="Case-insensitive search on branch_name or branch_code"),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> list[BranchSummary]:
    """
    Return all branches with area, region, account count, and overdue bill count.

    Supports five optional filters (all combinable with AND):
    - is_active:    true = active only, false = inactive only
    - region_id:    only branches in this region
    - area_id:      only branches in this area
    - banking_type: CONVENTIONAL or ISLAMIC
    - search:       branch_name ILIKE '%X%' OR branch_code ILIKE '%X%'

    Results are ordered by region → area → branch code for consistent grouping.
    The account_count and overdue_count columns are derived via subqueries and
    let the UI show branch health at a glance without additional round trips.
    """
    # Subquery: count of utility accounts per branch.
    account_sq = (
        select(
            UtilityAccount.branch_id,
            func.count(UtilityAccount.account_id).label("account_count"),
        )
        .group_by(UtilityAccount.branch_id)
        .subquery()
    )

    # Subquery: most recent status_id per bill (same pattern as bills router).
    latest_sq = (
        select(
            BillStatusHistory.bill_id,
            func.max(BillStatusHistory.status_id).label("max_status_id"),
        )
        .group_by(BillStatusHistory.bill_id)
        .subquery()
    )

    # Subquery: count of currently-OVERDUE bills per branch.
    overdue_sq = (
        select(
            UtilityAccount.branch_id,
            func.count(Bill.bill_id).label("overdue_count"),
        )
        .join(Bill, UtilityAccount.account_id == Bill.account_id)
        .join(latest_sq, Bill.bill_id == latest_sq.c.bill_id)
        .join(BillStatusHistory, BillStatusHistory.status_id == latest_sq.c.max_status_id)
        .where(BillStatusHistory.status == BillStatus.OVERDUE)
        .group_by(UtilityAccount.branch_id)
        .subquery()
    )

    query = (
        select(
            Branch, Area, Region,
            account_sq.c.account_count,
            overdue_sq.c.overdue_count,
        )
        .join(Area,   Branch.area_id   == Area.area_id)
        .join(Region, Area.region_id   == Region.region_id)
        .outerjoin(account_sq, Branch.branch_id == account_sq.c.branch_id)
        .outerjoin(overdue_sq, Branch.branch_id == overdue_sq.c.branch_id)
        # Consistent ordering matches the frontend's region-grouped layout.
        .order_by(Region.region_desc, Area.area_name, Branch.branch_code)
    )

    if is_active is not None:
        query = query.where(Branch.is_active == is_active)
    if region_id is not None:
        query = query.where(Region.region_id == region_id)
    if area_id is not None:
        query = query.where(Area.area_id == area_id)
    if banking_type is not None:
        query = query.where(Branch.banking_type == banking_type)
    if search:
        term = f"%{search}%"
        query = query.where(
            or_(Branch.branch_name.ilike(term), Branch.branch_code.ilike(term))
        )

    rows = db.execute(query).all()

    return [
        BranchSummary(
            branch_id=b.branch_id,
            branch_code=b.branch_code,
            branch_name=b.branch_name,
            banking_type=b.banking_type.value,
            is_active=b.is_active,
            area_id=a.area_id,
            area_name=a.area_name,
            region_id=r.region_id,
            region_desc=r.region_desc,
            created_at=b.created_at,
            account_count=acnt or 0,
            overdue_count=ov or 0,
        )
        for b, a, r, acnt, ov in rows
    ]


@router.get("/{branch_id}", response_model=BranchDetail)
def get_branch(
    branch_id: int,
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> BranchDetail:
    """
    Return full details for one branch, including the complete geography
    chain: City → Tehsil → District → Division → Province.
    Returns 404 if the branch does not exist.
    """
    return _get_branch_detail(db, branch_id)


@router.put("/{branch_id}", response_model=BranchDetail)
def update_branch(
    branch_id: int,
    body: BranchUpdate,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
) -> BranchDetail:
    """
    Update a branch's name, address, or active status.

    Only the fields you include in the request body are changed;
    omitted fields stay as they are.

    Every successful update writes an entry to the audit_log table
    recording who changed what, and what the values were before and after.
    """
    branch: Branch | None = db.get(Branch, branch_id)
    if branch is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail=f"Branch {branch_id} not found")

    before_snapshot = {
        "branch_name": branch.branch_name,
        "address":     branch.address,
        "is_active":   branch.is_active,
    }

    if body.branch_name is not None:
        branch.branch_name = body.branch_name
    if body.address is not None:
        branch.address = body.address
    if body.is_active is not None:
        branch.is_active = body.is_active

    after_snapshot = {
        "branch_name": branch.branch_name,
        "address":     branch.address,
        "is_active":   branch.is_active,
    }

    write_audit(
        db,
        actor_id=admin.user_id,
        action="BRANCH_UPDATE",
        entity_type="branch",
        entity_id=branch_id,
        before=before_snapshot,
        after=after_snapshot,
    )

    db.commit()

    return _get_branch_detail(db, branch_id)
