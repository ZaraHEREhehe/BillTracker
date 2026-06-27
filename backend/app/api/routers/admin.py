"""
Super Admin system administration endpoints.

POST /admin/reset-data  — wipe transactional tables (SUPER_ADMIN only).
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
from app.db.models.bill import Bill, BillStatusHistory
from app.db.models.scraping import ScrapeAttempt, ScrapeJob
from app.db.models.system import AdminUser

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
    Wipe all transactional data (bill, bill_status_history, scrape_job,
    scrape_attempt) after re-verifying the caller's current password.

    Tables left intact: branch, utility_account, utility_provider, admin_user,
    audit_log, region, area, and all reference/geography tables.

    An audit log entry is written (within the same transaction) before the
    wipe, so the action is permanently recorded even after the data is gone.
    """
    if not verify_password(body.current_password, admin.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect password. Reset aborted.",
        )

    wiped = ["scrape_attempt", "scrape_job", "bill_status_history", "bill"]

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
    db.execute(delete(ScrapeAttempt))
    db.execute(delete(ScrapeJob))
    db.execute(delete(BillStatusHistory))
    db.execute(delete(Bill))

    db.commit()

    return ResetResponse(
        detail="System data wiped successfully.",
        wiped_tables=wiped,
    )
