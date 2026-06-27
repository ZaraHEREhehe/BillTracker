"""
Reports API — DISCO Bill Report and DISCO Summary Report.

POST /reports/disco-bills    — detailed bill listing, returns file download
POST /reports/disco-summary  — bill count + total amount per DISCO, returns file download
GET  /reports/history        — caller's own report_run rows (newest first)

Region scope is enforced server-side on every data query regardless of the
values supplied in the request body.  Regional Users cannot see data outside
their assigned region even via direct API manipulation.
"""
from __future__ import annotations

import io
from datetime import date, datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db, get_region_scope
from app.db.models.bill import Bill, BillStatus, BillStatusHistory
from app.db.models.branch import Area, Branch, Region
from app.db.models.system import AdminUser, ReportFormat, ReportRun, ReportStatus
from app.db.models.utility import UtilityAccount, UtilityProvider

router = APIRouter(tags=["reports"])

MONTH_NAMES = [
    "", "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
]


# ---------------------------------------------------------------------------
# Request/response schemas
# ---------------------------------------------------------------------------

class DiscoBillsRequest(BaseModel):
    region_id:  int | None        = None
    area_id:    int | None        = None
    disco_ids:  list[int]         = []   # empty = all DISCOs
    date_from:  date | None       = None
    date_to:    date | None       = None
    format:     ReportFormat      = ReportFormat.XLSX


class DiscoSummaryRequest(BaseModel):
    region_id: int | None        = None
    area_id:   int | None        = None
    date_from: date | None       = None
    date_to:   date | None       = None
    format:    ReportFormat      = ReportFormat.XLSX


class ReportHistoryItem(BaseModel):
    report_id:   int
    report_type: str
    params_json: dict | None
    format:      str
    status:      str
    started_at:  datetime
    finished_at: datetime | None


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _effective_region(requested: int | None, scope: int | None) -> int | None:
    """
    Return the region_id that should actually be applied to the query.

    If the caller is a Regional User (scope is not None), their assigned
    region is always used — the value they submitted is ignored to prevent
    data leakage.
    """
    return scope if scope is not None else requested


def _current_status_subq():
    """Subquery that returns the latest status per bill_id."""
    return (
        select(BillStatusHistory.bill_id, BillStatusHistory.status)
        .where(
            BillStatusHistory.status_id == select(func.max(BillStatusHistory.status_id))
            .where(BillStatusHistory.bill_id == BillStatusHistory.bill_id)
            .correlate(BillStatusHistory)
            .scalar_subquery()
        )
        .subquery()
    )


def _write_run(
    db: Session,
    admin: AdminUser,
    report_type: str,
    params: dict,
    fmt: ReportFormat,
    *,
    success: bool,
) -> ReportRun:
    run = ReportRun(
        report_type=report_type,
        params_json=params,
        output_format=fmt,
        status=ReportStatus.SUCCESS if success else ReportStatus.FAILED,
        generated_by=admin.user_id,
        started_at=_now(),
        finished_at=_now(),
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return run


def _scope_label(region_id: int | None, area_id: int | None, db: Session) -> str:
    parts = []
    if region_id:
        r = db.get(Region, region_id)
        parts.append(r.region_desc if r else f"Region {region_id}")
    if area_id:
        a = db.get(Area, area_id)
        parts.append(a.area_name if a else f"Area {area_id}")
    return ", ".join(parts) if parts else "All Regions"


# ---------------------------------------------------------------------------
# XLSX / PDF generation
# ---------------------------------------------------------------------------

def _generate_xlsx(title: str, headers: list[str], rows: list[list]) -> io.BytesIO:
    """Build an openpyxl workbook and return it as an in-memory BytesIO."""
    import openpyxl
    from openpyxl.styles import Alignment, Font, PatternFill, Side, Border

    HEADER_FILL  = PatternFill("solid", fgColor="667EEA")
    HEADER_FONT  = Font(bold=True, color="FFFFFF", size=10)
    TITLE_FONT   = Font(bold=True, size=13, color="16242F")
    ALT_FILL     = PatternFill("solid", fgColor="F4F7FA")
    THIN_SIDE    = Side(style="thin", color="E4EAEF")
    CELL_BORDER  = Border(bottom=Side(style="thin", color="E4EAEF"))
    CENTER       = Alignment(horizontal="center", vertical="center")
    LEFT         = Alignment(horizontal="left",   vertical="center", wrap_text=True)

    wb  = openpyxl.Workbook()
    ws  = wb.active
    ws.title = title[:31]  # sheet names max 31 chars

    # Title row
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=len(headers))
    title_cell         = ws.cell(row=1, column=1, value=title)
    title_cell.font    = TITLE_FONT
    title_cell.alignment = CENTER
    ws.row_dimensions[1].height = 24

    # Generated-at row
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=len(headers))
    meta_cell          = ws.cell(row=2, column=1,
                                  value=f"Generated: {datetime.now().strftime('%d %b %Y %H:%M')}")
    meta_cell.font     = Font(italic=True, size=9, color="8B9299")
    meta_cell.alignment = CENTER

    # Header row
    for col_idx, h in enumerate(headers, 1):
        cell             = ws.cell(row=3, column=col_idx, value=h)
        cell.fill        = HEADER_FILL
        cell.font        = HEADER_FONT
        cell.alignment   = CENTER
        cell.border      = CELL_BORDER
    ws.row_dimensions[3].height = 18

    # Data rows
    for row_idx, row in enumerate(rows, 4):
        fill = ALT_FILL if row_idx % 2 == 0 else None
        for col_idx, val in enumerate(row, 1):
            cell           = ws.cell(row=row_idx, column=col_idx, value=val)
            cell.alignment = LEFT
            cell.border    = CELL_BORDER
            if fill:
                cell.fill  = fill
        ws.row_dimensions[row_idx].height = 16

    # Auto column widths (rough estimate)
    for col_idx, h in enumerate(headers, 1):
        col_vals   = [str(h)] + [str(r[col_idx - 1]) for r in rows if r[col_idx - 1] is not None]
        max_len    = min(max((len(v) for v in col_vals), default=10), 50)
        ws.column_dimensions[openpyxl.utils.get_column_letter(col_idx)].width = max_len + 2

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return buf


def _generate_csv(title: str, headers: list[str], rows: list[list]) -> io.BytesIO:
    """Build a UTF-8 CSV and return it as an in-memory BytesIO."""
    import csv

    buf = io.BytesIO()
    wrapper = io.TextIOWrapper(buf, encoding="utf-8-sig", newline="")
    writer = csv.writer(wrapper)
    writer.writerow([title])
    writer.writerow([f"Generated: {datetime.now().strftime('%d %b %Y %H:%M')}"])
    writer.writerow([])
    writer.writerow(headers)
    for row in rows:
        writer.writerow([str(c) if c is not None else "" for c in row])
    wrapper.flush()
    wrapper.detach()
    buf.seek(0)
    return buf


def _stream(buf: io.BytesIO, fmt: ReportFormat, filename_base: str) -> Response:
    if fmt == ReportFormat.XLSX:
        media_type = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        filename   = f"{filename_base}.xlsx"
    else:
        media_type = "text/csv; charset=utf-8"
        filename   = f"{filename_base}.csv"

    return Response(
        content=buf.read(),
        media_type=media_type,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("/history", response_model=list[ReportHistoryItem])
def get_history(
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
) -> list[ReportHistoryItem]:
    """Return the caller's own report_run rows, newest first."""
    rows = db.scalars(
        select(ReportRun)
        .where(ReportRun.generated_by == admin.user_id)
        .order_by(ReportRun.started_at.desc())
        .limit(100)
    ).all()
    return [
        ReportHistoryItem(
            report_id   = r.report_id,
            report_type = r.report_type,
            params_json = r.params_json,
            format      = r.output_format.value,
            status      = r.status.value,
            # Mark as UTC so JS Date.parse treats them as UTC, not local time
            started_at  = r.started_at.replace(tzinfo=timezone.utc),
            finished_at = r.finished_at.replace(tzinfo=timezone.utc) if r.finished_at else None,
        )
        for r in rows
    ]


@router.post("/disco-bills")
def disco_bills_report(
    body: DiscoBillsRequest,
    db: Session     = Depends(get_db),
    admin: AdminUser = Depends(get_current_admin),
    scope: int | None = Depends(get_region_scope),
) -> StreamingResponse:
    """
    Generate a detailed bill listing scoped to the requested region/area/DISCOs.

    The region scope is enforced server-side: Regional Users always see only
    their own region regardless of what they submit in the request body.
    """
    eff_region = _effective_region(body.region_id, scope)

    # Latest status per bill via correlated max(status_id) subquery
    latest_status_sq = (
        select(func.max(BillStatusHistory.status_id))
        .where(BillStatusHistory.bill_id == Bill.bill_id)
        .correlate(Bill)
        .scalar_subquery()
    )

    q = (
        select(
            Branch.branch_name,
            UtilityAccount.consumer_no,
            UtilityProvider.provider_name,
            Bill.amount_payable,
            Bill.gst_amount,
            Bill.income_tax_amount,
            Bill.arrears,
            Bill.due_date,
            Bill.billing_month,
            Bill.billing_year,
            BillStatusHistory.status,
        )
        .join(UtilityAccount, Bill.account_id        == UtilityAccount.account_id)
        .join(UtilityProvider, UtilityAccount.provider_id == UtilityProvider.provider_id)
        .join(Branch,          UtilityAccount.branch_id   == Branch.branch_id)
        .join(Area,            Branch.area_id              == Area.area_id)
        .outerjoin(BillStatusHistory, BillStatusHistory.status_id == latest_status_sq)
    )

    if eff_region is not None:
        q = q.where(Area.region_id == eff_region)
    if body.area_id is not None:
        q = q.where(Branch.area_id == body.area_id)
    if body.disco_ids:
        q = q.where(UtilityAccount.provider_id.in_(body.disco_ids))
    if body.date_from is not None:
        q = q.where(Bill.due_date >= body.date_from)
    if body.date_to is not None:
        q = q.where(Bill.due_date <= body.date_to)

    q = q.order_by(Branch.branch_name, UtilityProvider.provider_name, Bill.due_date.desc())

    results = db.execute(q).all()

    headers = ["Branch", "Consumer No.", "DISCO", "Total Bill (Rs)", "GST (Rs)",
               "Income Tax (Rs)", "Arrears (Rs)", "Status", "Due Date", "Period"]
    rows = [
        [
            r.branch_name,
            r.consumer_no,
            r.provider_name,
            float(r.amount_payable) if r.amount_payable else 0,
            float(r.gst_amount)         if r.gst_amount         else "-",
            float(r.income_tax_amount)  if r.income_tax_amount   else "-",
            float(r.arrears)            if r.arrears             else "-",
            r.status.value if r.status else "UNKNOWN",
            str(r.due_date),
            f"{MONTH_NAMES[r.billing_month]} {r.billing_year}",
        ]
        for r in results
    ]

    scope_label = _scope_label(eff_region, body.area_id, db)
    title = f"DISCO Bill Report - {scope_label}"
    if body.date_from or body.date_to:
        date_range = f"{body.date_from or ''} to {body.date_to or ''}"
        title += f" ({date_range})"

    # Write run record (non-fatal if it fails)
    try:
        _write_run(
            db, admin, "DISCO_BILLS",
            {
                "region_id": eff_region, "area_id": body.area_id,
                "disco_ids": body.disco_ids,
                "date_from": str(body.date_from) if body.date_from else None,
                "date_to":   str(body.date_to)   if body.date_to   else None,
                "format": body.format.value,
                "row_count": len(rows),
            },
            body.format, success=True,
        )
    except Exception:
        pass

    if body.format == ReportFormat.XLSX:
        buf = _generate_xlsx(title, headers, rows)
    else:
        buf = _generate_csv(title, headers, rows)

    return _stream(buf, body.format, "disco_bill_report")


@router.post("/disco-summary")
def disco_summary_report(
    body: DiscoSummaryRequest,
    db: Session       = Depends(get_db),
    admin: AdminUser  = Depends(get_current_admin),
    scope: int | None = Depends(get_region_scope),
) -> StreamingResponse:
    """
    Generate a per-DISCO summary: bill count + total amount within scope.
    """
    eff_region = _effective_region(body.region_id, scope)

    q = (
        select(
            UtilityProvider.provider_name,
            func.count(Bill.bill_id).label("bill_count"),
            func.sum(Bill.amount_payable).label("total_amount"),
            func.sum(Bill.gst_amount).label("total_gst"),
            func.sum(Bill.income_tax_amount).label("total_tax"),
            func.sum(Bill.arrears).label("total_arrears"),
        )
        .join(UtilityAccount, Bill.account_id        == UtilityAccount.account_id)
        .join(UtilityProvider, UtilityAccount.provider_id == UtilityProvider.provider_id)
        .join(Branch,          UtilityAccount.branch_id   == Branch.branch_id)
        .join(Area,            Branch.area_id              == Area.area_id)
        .group_by(UtilityProvider.provider_id, UtilityProvider.provider_name)
    )

    if eff_region is not None:
        q = q.where(Area.region_id == eff_region)
    if body.area_id is not None:
        q = q.where(Branch.area_id == body.area_id)
    if body.date_from is not None:
        q = q.where(Bill.due_date >= body.date_from)
    if body.date_to is not None:
        q = q.where(Bill.due_date <= body.date_to)

    q = q.order_by(func.sum(Bill.amount_payable).desc())
    results = db.execute(q).all()

    headers = ["DISCO", "Bill Count", "Total Amount (Rs)", "Total GST (Rs)",
               "Total Tax (Rs)", "Total Arrears (Rs)"]
    rows = [
        [
            r.provider_name,
            r.bill_count,
            round(float(r.total_amount or 0), 2),
            round(float(r.total_gst    or 0), 2),
            round(float(r.total_tax    or 0), 2),
            round(float(r.total_arrears or 0), 2),
        ]
        for r in results
    ]

    scope_label = _scope_label(eff_region, body.area_id, db)
    title = f"DISCO Summary Report - {scope_label}"
    if body.date_from or body.date_to:
        date_range = f"{body.date_from or ''} to {body.date_to or ''}"
        title += f" ({date_range})"

    try:
        _write_run(
            db, admin, "DISCO_SUMMARY",
            {
                "region_id": eff_region, "area_id": body.area_id,
                "date_from": str(body.date_from) if body.date_from else None,
                "date_to":   str(body.date_to)   if body.date_to   else None,
                "format": body.format.value,
                "row_count": len(rows),
            },
            body.format, success=True,
        )
    except Exception:
        pass

    if body.format == ReportFormat.XLSX:
        buf = _generate_xlsx(title, headers, rows)
    else:
        buf = _generate_csv(title, headers, rows)

    return _stream(buf, body.format, "disco_summary_report")
