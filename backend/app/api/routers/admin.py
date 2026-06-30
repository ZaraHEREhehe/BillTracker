"""
Super Admin system administration endpoints.

POST /admin/reset-data  — wipe (almost) every table (SUPER_ADMIN only).
                          Requires current password re-verification.
                          Writes one AuditLog entry before wiping.
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.api.deps import get_db, require_super_admin
from app.core.audit import write_audit
from app.core.security import verify_password
from app.db.models.alert import Alert
from app.db.models.bill import Bill, BillStatusHistory
from app.db.models.branch import Area, Branch
from app.db.models.geography import City, District, Division, Province, Tehsil
from app.db.models.note import AdminNote
from app.db.models.scraping import ScrapeAttempt, ScrapeJob
from app.db.models.system import AccessRequest, AdminUser, ReportRun, SystemMetric
from app.db.models.utility import UtilityAccount, UtilityAccountChange, UtilityProvider, UtilityType

router = APIRouter(tags=["admin"])


class ResetRequest(BaseModel):
    current_password: str


class ResetResponse(BaseModel):
    detail: str
    wiped_tables: list[str]


@router.post("/reset-data", response_model=ResetResponse)
def reset_data(
    body: ResetRequest,
    db: Session = Depends(get_db),
    admin: AdminUser = Depends(require_super_admin),
) -> ResetResponse:
    """
    Wipe every table except admin_user, audit_log, and region, after
    re-verifying the caller's current password.

    admin_user and audit_log are kept so the caller isn't locked out and the
    reset itself stays auditable. region is kept because admin_user.region_id
    has a hard FK to it (REGIONAL_USER accounts require a valid region) —
    wiping region would break those accounts since admin_user is preserved.

    An audit log entry is written (within the same transaction) before the
    wipe, so the action is permanently recorded even after the data is gone.
    """
    if not verify_password(body.current_password, admin.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect password. Reset aborted.",
        )

    wiped = [
        "bill_status_history", "alert", "utility_account_change", "bill",
        "scrape_attempt", "scrape_job", "utility_account", "report_run",
        "admin_note", "access_request", "branch", "utility_provider",
        "utility_type", "area", "city", "tehsil", "district", "division",
        "province", "system_metric",
    ]

    # Write audit log entry first — part of the same transaction so it's
    # atomic with the deletes.  If the transaction rolls back, neither
    # the audit entry nor the deletes survive.
    write_audit(
        db,
        actor_id    = admin.user_id,
        action      = "SYSTEM_RESET",
        entity_type = "system",
        entity_id   = "all",
        before      = None,
        after       = {"wiped_tables": wiped},
    )

    # Delete in FK-safe order: children before parents
    db.execute(delete(BillStatusHistory))
    db.execute(delete(Alert))
    db.execute(delete(UtilityAccountChange))
    db.execute(delete(Bill))
    db.execute(delete(ScrapeAttempt))
    db.execute(delete(ScrapeJob))
    db.execute(delete(UtilityAccount))
    db.execute(delete(ReportRun))
    db.execute(delete(AdminNote))
    db.execute(delete(AccessRequest))
    db.execute(delete(Branch))
    db.execute(delete(UtilityProvider))
    db.execute(delete(UtilityType))
    db.execute(delete(Area))
    db.execute(delete(City))
    db.execute(delete(Tehsil))
    db.execute(delete(District))
    db.execute(delete(Division))
    db.execute(delete(Province))
    db.execute(delete(SystemMetric))

    db.commit()

    return ResetResponse(
        detail="System data wiped successfully.",
        wiped_tables=wiped,
    )
