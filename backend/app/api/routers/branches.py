"""
Branches API — CRUD for bank branches.

All endpoints require a valid JWT (Bearer token).
"""
import io
import re
from datetime import datetime
from typing import Any, Literal

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db, get_region_scope, require_admin_or_above, require_super_admin
from app.core.audit import write_audit
from app.db.models.bill import Bill, BillStatus, BillStatusHistory
from app.db.models.branch import Area, BankingType, Branch, Region
from app.db.models.geography import City, District, Division, Province, Tehsil
from app.db.models.system import AdminUser
from app.db.models.utility import UtilityAccount

router = APIRouter(tags=["branches"])

# ---------------------------------------------------------------------------
# Excel column name → internal field map (case-insensitive, trimmed)
# ---------------------------------------------------------------------------

_COL_MAP: dict[str, str] = {
    "branch code":   "branch_code",
    "branchcode":    "branch_code",
    "code":          "branch_code",
    "branch name":   "branch_name",
    "branchname":    "branch_name",
    "name":          "branch_name",
    "address":       "address",
    "bank group":    "bank_group",
    "bankgroup":     "bank_group",
    "group":         "bank_group",
    "banking type":  "banking_type",
    "bankingtype":   "banking_type",
    "type":          "banking_type",
    "area":          "area_name",
    "area name":     "area_name",
    "region":        "region_name",
    "region name":   "region_name",
    "city":          "city_name",
    "city name":     "city_name",
    "active":        "is_active",
    "status":        "is_active",
}

_REQUIRED_COLS = {"branch_code", "branch_name"}

_FIELD_LABELS: dict[str, str] = {
    "branch_code":  "Branch Code",
    "branch_name":  "Branch Name",
    "address":      "Address",
    "bank_group":   "Bank Group",
    "banking_type": "Banking Type",
    "area_name":    "Area",
    "city_name":    "City",
    "is_active":    "Active",
}

_SUB_BRANCH_RE = re.compile(r"^(\d+)[A-Za-z]+$")

_MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB — protect against DoS uploads (H-04)
_XLSX_MAGIC = b"PK\x03\x04"          # ZIP magic bytes; all .xlsx files are ZIP archives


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


class BranchPage(BaseModel):
    items: list[BranchSummary]
    total: int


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


class BranchCreate(BaseModel):
    """All fields required to create a new branch."""
    branch_code:  str
    branch_name:  str
    area_id:      int
    city_id:      int
    address:      str | None = None
    bank_group:   str | None = None
    banking_type: BankingType = BankingType.CONVENTIONAL
    is_active:    bool = True


# ---------------------------------------------------------------------------
# Bulk-upload schemas
# ---------------------------------------------------------------------------

class BulkDiffField(BaseModel):
    field:       str
    label:       str
    excel_value: Any
    db_value:    Any


class BulkIssue(BaseModel):
    type:       str   # MISSING_FIELD | AREA_NOT_FOUND | CITY_NOT_FOUND |
                      # DUPLICATE_IN_FILE | MISSING_PARENT
    message:    str
    resolution: str | None = None   # "area_id" | "city_id" | null


class BulkPreviewRow(BaseModel):
    row_num:      int
    state:        Literal["NEW", "UPDATE", "NO_CHANGE", "NEEDS_ATTENTION"]
    branch_code:  str | None
    branch_name:  str | None
    address:      str | None
    bank_group:   str | None
    banking_type: str | None
    area_name:    str | None
    city_name:    str | None
    is_active:    bool | None
    # Resolved IDs (null when NEEDS_ATTENTION for that field)
    area_id:      int | None
    city_id:      int | None
    # Existing DB record info (populated when branch_code already exists in DB)
    db_branch_id: int | None
    db_values:    dict | None   # snapshot of current DB fields for client-side diff
    diff:         list[BulkDiffField] | None
    issues:       list[BulkIssue] | None


class BulkPreviewSummary(BaseModel):
    new_count:             int
    update_count:          int
    no_change_count:       int
    needs_attention_count: int


class BulkPreviewResponse(BaseModel):
    rows:    list[BulkPreviewRow]
    summary: BulkPreviewSummary


class BulkCommitRow(BaseModel):
    """One confirmed row sent back by the frontend to the commit endpoint."""
    action:       Literal["CREATE", "UPDATE"]
    # For CREATE: all fields; for UPDATE: branch_id + user-chosen field values
    branch_id:    int | None = None   # UPDATE only
    branch_code:  str
    branch_name:  str
    area_id:      int
    city_id:      int
    address:      str | None = None
    bank_group:   str | None = None
    banking_type: str = "CONVENTIONAL"
    is_active:    bool = True


class BulkCommitRequest(BaseModel):
    rows: list[BulkCommitRow]


class BulkCommitReport(BaseModel):
    created_count: int
    updated_count: int
    errors:        list[str]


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

@router.get("/", response_model=BranchPage)
def list_branches(
    is_active:    bool | None        = Query(default=None, description="Filter by active status"),
    region_id:    int | None         = Query(default=None, description="Filter by region"),
    area_id:      int | None         = Query(default=None, description="Filter by area"),
    region_ids:   list[int]          = Query(default=[], description="Filter by multiple regions"),
    area_ids:     list[int]          = Query(default=[], description="Filter by multiple areas"),
    banking_type: list[BankingType] | None = Query(default=None, description="Filter by banking type(s) (CONVENTIONAL and/or ISLAMIC)"),
    search:       str | None         = Query(default=None, description="Case-insensitive search on branch_name or branch_code"),
    limit:        int                = Query(default=20,   ge=1, le=200),
    offset:       int                = Query(default=0,    ge=0),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> BranchPage:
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

    # Region: _region_scope always wins, then list, then single value
    if _region_scope is not None:
        query = query.where(Region.region_id == _region_scope)
    elif region_ids:
        query = query.where(Region.region_id.in_(region_ids))
    elif region_id is not None:
        query = query.where(Region.region_id == region_id)

    # Area: list takes precedence over single value
    if area_ids:
        query = query.where(Area.area_id.in_(area_ids))
    elif area_id is not None:
        query = query.where(Area.area_id == area_id)
    if banking_type:
        query = query.where(Branch.banking_type.in_(banking_type))
    if search:
        term = f"%{search}%"
        query = query.where(
            or_(Branch.branch_name.ilike(term), Branch.branch_code.ilike(term))
        )

    total = db.scalar(select(func.count()).select_from(query.subquery()))

    rows = db.execute(query.offset(offset).limit(limit)).all()

    return BranchPage(
        total=total or 0,
        items=[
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
        ],
    )


@router.get("/{branch_id}", response_model=BranchDetail)
def get_branch(
    branch_id: int,
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> BranchDetail:
    """
    Return full details for one branch, including the complete geography
    chain: City → Tehsil → District → Division → Province.
    Returns 404 if the branch does not exist or is outside the user's region (H-05).
    """
    detail = _get_branch_detail(db, branch_id)
    if _region_scope is not None and detail.region_id != _region_scope:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail=f"Branch {branch_id} not found")
    return detail


@router.post("/", response_model=BranchDetail, status_code=status.HTTP_201_CREATED)
def create_branch(
    body: BranchCreate,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_admin_or_above),
) -> BranchDetail:
    """
    Create a new branch.

    Returns 409 if branch_code already exists.
    Returns 422 if area_id or city_id do not exist in the database.
    Writes one BRANCH_CREATE audit_log entry.
    """
    code = body.branch_code.strip()
    if not code:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                            detail="Branch Code is required.")
    if not body.branch_name.strip():
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                            detail="Branch Name is required.")

    existing = db.scalar(select(Branch).where(Branch.branch_code == code))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Branch code '{code}' already exists.",
        )

    if db.get(Area, body.area_id) is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                            detail=f"Area {body.area_id} not found.")
    if db.get(City, body.city_id) is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                            detail=f"City {body.city_id} not found.")

    branch = Branch(
        branch_code=code,
        branch_name=body.branch_name.strip(),
        area_id=body.area_id,
        city_id=body.city_id,
        address=body.address.strip() if body.address else None,
        bank_group=body.bank_group.strip() if body.bank_group else None,
        banking_type=body.banking_type,
        is_active=body.is_active,
    )
    db.add(branch)
    db.flush()

    write_audit(
        db,
        actor_id=admin.user_id,
        action="BRANCH_CREATE",
        entity_type="branch",
        entity_id=branch.branch_id,
        before=None,
        after={
            "branch_code":  branch.branch_code,
            "branch_name":  branch.branch_name,
            "area_id":      branch.area_id,
            "city_id":      branch.city_id,
            "address":      branch.address,
            "bank_group":   branch.bank_group,
            "banking_type": branch.banking_type.value,
            "is_active":    branch.is_active,
        },
    )
    db.commit()
    return _get_branch_detail(db, branch.branch_id)


@router.put("/{branch_id}", response_model=BranchDetail)
def update_branch(
    branch_id: int,
    body: BranchUpdate,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_admin_or_above),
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


# ---------------------------------------------------------------------------
# Bulk-upload helpers
# ---------------------------------------------------------------------------

def _norm(s: Any) -> str:
    """Lower-case, strip — used for case-insensitive name matching."""
    return str(s or "").strip().lower()


def _norm_banking_type(s: Any) -> str:
    v = str(s or "").strip().upper()
    return "ISLAMIC" if v in ("ISLAMIC", "I", "ISL") else "CONVENTIONAL"


def _parse_is_active(v: Any) -> bool:
    if isinstance(v, bool):
        return v
    return str(v).strip().lower() in ("true", "1", "yes", "active", "y")


def _str_or_none(v: Any) -> str | None:
    s = str(v).strip() if v is not None else ""
    return s or None


# ---------------------------------------------------------------------------
# Bulk-upload endpoints
# ---------------------------------------------------------------------------

@router.post(
    "/bulk-upload/preview",
    response_model=BulkPreviewResponse,
    summary="Parse an Excel file and classify each row — writes nothing to the DB",
)
async def bulk_upload_preview(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> BulkPreviewResponse:
    """
    Read-only analysis endpoint.

    Accepts a .xlsx file, classifies every data row as:
      NEW            — branch_code not in DB
      UPDATE         — branch_code exists, ≥1 field differs
      NO_CHANGE      — branch_code exists, all fields match
      NEEDS_ATTENTION — missing required field, unmatched Area/City name,
                        duplicate branch_code within the file, or a sub-branch
                        whose parent doesn't exist

    Nothing is written to the database.
    """
    if not (file.filename or "").lower().endswith((".xlsx",)):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Only .xlsx files are accepted.",
        )

    content = await file.read()

    # File size guard — reject before parsing to prevent memory exhaustion (H-04)
    if len(content) > _MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="File too large. Maximum upload size is 10 MB.",
        )

    # MIME / magic-byte guard — verify content is actually a ZIP/OOXML file (L-04)
    if not content[:4] == _XLSX_MAGIC:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="File content does not appear to be a valid .xlsx file.",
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

    # Map raw header names → internal field names
    raw_headers = [str(h or "").strip() for h in all_rows[0]]
    col_index: dict[str, int] = {}
    for idx, h in enumerate(raw_headers):
        internal = _COL_MAP.get(h.lower())
        if internal and internal not in col_index:
            col_index[internal] = idx

    missing_cols = _REQUIRED_COLS - col_index.keys()
    if missing_cols:
        labels = [_FIELD_LABELS.get(f, f) for f in sorted(missing_cols)]
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Required columns not found: {', '.join(labels)}. "
                   f"Check column headers match the expected names.",
        )

    data_rows = all_rows[1:]

    # Build DB lookup tables (one query each)
    area_db_rows = db.execute(select(Area, Region).join(Region)).all()
    area_by_name: dict[str, Area] = {_norm(a.area_name): a for a, _ in area_db_rows}

    city_db_rows = db.execute(select(City)).all()
    city_by_name: dict[str, City] = {_norm(c.city_name): c for (c,) in city_db_rows}

    branch_db_rows = db.execute(select(Branch, Area).join(Area)).all()
    branch_by_code: dict[str, tuple[Branch, Area]] = {
        _norm(b.branch_code): (b, a) for b, a in branch_db_rows
    }

    # Detect branch_codes that appear more than once within this file.
    # code_to_rows lets us name the other row(s) in the error message so the
    # user can actually find the duplicate instead of guessing.
    file_codes: list[str | None] = []
    code_to_rows: dict[str, list[int]] = {}
    for row_idx, row in enumerate(data_rows):
        raw = row[col_index["branch_code"]] if "branch_code" in col_index else None
        code = _norm(raw) if raw is not None else None
        file_codes.append(code)
        if code:
            rnum = row_idx + 2  # 1-indexed + header row
            code_to_rows.setdefault(code, []).append(rnum)

    code_freq: dict[str, int] = {c: len(rs) for c, rs in code_to_rows.items()}

    file_code_set: set[str] = {c for c in file_codes if c}

    result_rows: list[BulkPreviewRow] = []

    for row_idx, row in enumerate(data_rows):
        row_num = row_idx + 2  # Excel row number (1-indexed + header)

        def _cell(field: str) -> Any:
            idx = col_index.get(field)
            return row[idx] if idx is not None and idx < len(row) else None

        raw_code      = _cell("branch_code")
        raw_name      = _cell("branch_name")
        raw_address   = _cell("address")
        raw_bankgroup = _cell("bank_group")
        raw_btype     = _cell("banking_type")
        raw_area      = _cell("area_name")
        raw_city      = _cell("city_name")
        raw_active    = _cell("is_active")

        branch_code  = _norm(raw_code) if raw_code is not None else None
        branch_name  = _str_or_none(raw_name)
        address      = _str_or_none(raw_address)
        bank_group   = _str_or_none(raw_bankgroup)
        banking_type = _norm_banking_type(raw_btype) if raw_btype is not None else "CONVENTIONAL"
        area_name    = _str_or_none(raw_area)
        city_name    = _str_or_none(raw_city)
        is_active    = _parse_is_active(raw_active) if raw_active is not None else True

        issues: list[BulkIssue] = []

        # Required field checks
        if not branch_code:
            issues.append(BulkIssue(type="MISSING_FIELD", message="Branch Code is required"))
        if not branch_name:
            issues.append(BulkIssue(type="MISSING_FIELD", message="Branch Name is required"))

        # Duplicate within this file — include the other row numbers so the
        # user can see exactly which rows conflict with each other.
        if branch_code and code_freq.get(branch_code, 0) > 1:
            other_rows = [r for r in code_to_rows.get(branch_code, []) if r != row_num]
            if len(other_rows) == 1:
                loc = f"row {other_rows[0]}"
            else:
                loc = "rows " + ", ".join(str(r) for r in other_rows[:4])
            issues.append(BulkIssue(
                type="DUPLICATE_IN_FILE",
                message=f"Branch Code '{raw_code}' also appears in {loc} of this file — each code must be unique",
            ))

        # Sub-branch parent check
        if branch_code:
            m = _SUB_BRANCH_RE.match(branch_code.upper())
            if m:
                parent_norm = _norm(m.group(1))
                if parent_norm not in branch_by_code and parent_norm not in file_code_set:
                    issues.append(BulkIssue(
                        type="MISSING_PARENT",
                        message=(
                            f"This looks like a sub-branch of '{m.group(1).upper()}', "
                            f"but that parent branch doesn't exist in the database "
                            f"or elsewhere in this file"
                        ),
                    ))

        # Area lookup
        area_id: int | None = None
        if area_name:
            matched_area = area_by_name.get(_norm(area_name))
            if matched_area:
                area_id = matched_area.area_id
            else:
                issues.append(BulkIssue(
                    type="AREA_NOT_FOUND",
                    message=f"Area '{area_name}' doesn't match any area in the system — select the correct one below",
                    resolution="area_id",
                ))
        elif "area_name" in col_index:
            issues.append(BulkIssue(type="MISSING_FIELD", message="Area is required"))

        # City lookup
        city_id: int | None = None
        if city_name:
            matched_city = city_by_name.get(_norm(city_name))
            if matched_city:
                city_id = matched_city.city_id
            else:
                issues.append(BulkIssue(
                    type="CITY_NOT_FOUND",
                    message=f"City '{city_name}' doesn't match any city in the system — select the correct one below",
                    resolution="city_id",
                ))

        # Existing DB record for this branch_code
        db_entry = branch_by_code.get(branch_code) if branch_code else None
        db_branch: Branch | None = db_entry[0] if db_entry else None
        db_branch_area: Area | None = db_entry[1] if db_entry else None

        db_values: dict | None = None
        diff: list[BulkDiffField] | None = None

        if db_branch:
            db_values = {
                "branch_name":  db_branch.branch_name,
                "address":      db_branch.address,
                "bank_group":   db_branch.bank_group,
                "banking_type": db_branch.banking_type.value,
                "area_id":      db_branch.area_id,
                "area_name":    db_branch_area.area_name if db_branch_area else None,
                "city_id":      db_branch.city_id,
                "is_active":    db_branch.is_active,
            }

        # Determine final state
        if issues:
            state: Literal["NEW", "UPDATE", "NO_CHANGE", "NEEDS_ATTENTION"] = "NEEDS_ATTENTION"
        elif db_branch is None:
            state = "NEW"
        else:
            cmp_pairs = [
                ("branch_name",  "Branch Name",  branch_name,  db_branch.branch_name),
                ("address",      "Address",       address,       db_branch.address),
                ("bank_group",   "Bank Group",    bank_group,    db_branch.bank_group),
                ("banking_type", "Banking Type",  banking_type,  db_branch.banking_type.value),
                ("area_id",      "Area",          area_id,       db_branch.area_id),
                ("city_id",      "City",          city_id,       db_branch.city_id),
                ("is_active",    "Active",        is_active,     db_branch.is_active),
            ]
            diff = [
                BulkDiffField(field=f, label=lbl, excel_value=ev, db_value=dv)
                for f, lbl, ev, dv in cmp_pairs
                if ev != dv
            ]
            state = "UPDATE" if diff else "NO_CHANGE"

        result_rows.append(BulkPreviewRow(
            row_num=row_num,
            state=state,
            branch_code=branch_code,
            branch_name=branch_name,
            address=address,
            bank_group=bank_group,
            banking_type=banking_type,
            area_name=area_name,
            city_name=city_name,
            is_active=is_active,
            area_id=area_id,
            city_id=city_id,
            db_branch_id=db_branch.branch_id if db_branch else None,
            db_values=db_values,
            diff=diff if diff else None,
            issues=issues if issues else None,
        ))

    summary = BulkPreviewSummary(
        new_count=sum(1 for r in result_rows if r.state == "NEW"),
        update_count=sum(1 for r in result_rows if r.state == "UPDATE"),
        no_change_count=sum(1 for r in result_rows if r.state == "NO_CHANGE"),
        needs_attention_count=sum(1 for r in result_rows if r.state == "NEEDS_ATTENTION"),
    )
    return BulkPreviewResponse(rows=result_rows, summary=summary)


@router.post(
    "/bulk-upload/commit",
    response_model=BulkCommitReport,
    summary="Write confirmed bulk-upload rows — single atomic transaction",
)
def bulk_upload_commit(
    body: BulkCommitRequest,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_admin_or_above),
) -> BulkCommitReport:
    """
    Write path for bulk imports.  All rows are committed in a single database
    transaction — either every row succeeds or nothing is written.

    The frontend sends only the rows the user confirmed (NEW → CREATE,
    UPDATE → UPDATE after conflict resolution).  NO_CHANGE and unresolved
    NEEDS_ATTENTION rows must be excluded before calling this endpoint.

    Audit-log entries for each row are tagged with ``_source: bulk_import``
    so they can be distinguished from manual single-row edits.
    """
    if not body.rows:
        return BulkCommitReport(created_count=0, updated_count=0, errors=[])

    errors: list[str] = []
    created = 0
    updated = 0

    try:
        for row in body.rows:
            try:
                bt = BankingType(row.banking_type)
            except ValueError:
                bt = BankingType.CONVENTIONAL

            if row.action == "CREATE":
                existing = db.scalar(
                    select(Branch).where(Branch.branch_code == row.branch_code)
                )
                if existing:
                    errors.append(
                        f"Row with Branch Code '{row.branch_code}': already exists "
                        f"(may have been created between preview and import)."
                    )
                    continue

                branch = Branch(
                    branch_code=row.branch_code,
                    branch_name=row.branch_name,
                    area_id=row.area_id,
                    city_id=row.city_id,
                    address=row.address,
                    bank_group=row.bank_group,
                    banking_type=bt,
                    is_active=row.is_active,
                )
                db.add(branch)
                db.flush()
                write_audit(
                    db,
                    actor_id=admin.user_id,
                    action="BRANCH_BULK_CREATE",
                    entity_type="branch",
                    entity_id=branch.branch_id,
                    before=None,
                    after={
                        "branch_code":  branch.branch_code,
                        "branch_name":  branch.branch_name,
                        "area_id":      branch.area_id,
                        "city_id":      branch.city_id,
                        "address":      branch.address,
                        "bank_group":   branch.bank_group,
                        "banking_type": branch.banking_type.value,
                        "is_active":    branch.is_active,
                        "_source":      "bulk_import",
                    },
                )
                created += 1

            elif row.action == "UPDATE":
                if row.branch_id is None:
                    errors.append(
                        f"Row with Branch Code '{row.branch_code}': "
                        f"UPDATE action is missing branch_id."
                    )
                    continue

                branch = db.get(Branch, row.branch_id)
                if branch is None:
                    errors.append(
                        f"Row with Branch Code '{row.branch_code}': "
                        f"branch_id {row.branch_id} not found in database."
                    )
                    continue

                before = {
                    "branch_name":  branch.branch_name,
                    "address":      branch.address,
                    "bank_group":   branch.bank_group,
                    "banking_type": branch.banking_type.value,
                    "area_id":      branch.area_id,
                    "city_id":      branch.city_id,
                    "is_active":    branch.is_active,
                }
                branch.branch_name  = row.branch_name
                branch.address      = row.address
                branch.bank_group   = row.bank_group
                branch.banking_type = bt
                branch.area_id      = row.area_id
                branch.city_id      = row.city_id
                branch.is_active    = row.is_active

                write_audit(
                    db,
                    actor_id=admin.user_id,
                    action="BRANCH_BULK_UPDATE",
                    entity_type="branch",
                    entity_id=branch.branch_id,
                    before=before,
                    after={
                        "branch_name":  branch.branch_name,
                        "address":      branch.address,
                        "bank_group":   branch.bank_group,
                        "banking_type": branch.banking_type.value,
                        "area_id":      branch.area_id,
                        "city_id":      branch.city_id,
                        "is_active":    branch.is_active,
                        "_source":      "bulk_import",
                    },
                )
                updated += 1

        if errors:
            # At least one row failed validation — roll back everything so the
            # database is not left in a partial state.
            db.rollback()
            return BulkCommitReport(created_count=0, updated_count=0, errors=errors)

        db.commit()

    except Exception as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Import failed — all changes rolled back: {exc}",
        )

    return BulkCommitReport(created_count=created, updated_count=updated, errors=[])
