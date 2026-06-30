"""Maintenance tasks: status sweeps, archiving, metric capture."""
from datetime import date, datetime, timezone

from sqlalchemy import func, select

import app.db.base  # noqa: F401 — ensures all ORM models are registered before queries
from app.db.models.bill import Bill, BillStatus, BillStatusHistory
from app.db.session import SessionLocal
from app.workers.celery_app import celery_app


def _today() -> date:
    return datetime.now(timezone.utc).date()


@celery_app.task(name="tasks.maintenance.mark_overdue_bills")
def mark_overdue_bills():
    """
    Nightly: any bill whose LATEST status is UNPAID and whose due_date has
    passed gets a new bill_status_history row with status=OVERDUE, is_manual=False
    (architecture §8.3 — the bill row itself is never mutated, only appended to).

    Idempotent by construction: the query only matches bills whose latest status
    is still UNPAID. Once a bill is flipped to OVERDUE, its latest status is
    OVERDUE, so a second run of this task (same day or any later day) will not
    match it again — no duplicate OVERDUE rows are ever created for one bill.
    """
    db = SessionLocal()
    try:
        # Latest-status-per-bill subquery — same pattern used by bills.py and
        # the alert checks: the row with the highest status_id for each bill_id
        # is that bill's current status.
        latest_sq = (
            select(
                BillStatusHistory.bill_id,
                func.max(BillStatusHistory.status_id).label("max_sid"),
            )
            .group_by(BillStatusHistory.bill_id)
            .subquery()
        )

        today = _today()
        overdue_bills = db.scalars(
            select(Bill)
            .join(latest_sq, Bill.bill_id == latest_sq.c.bill_id)
            .join(BillStatusHistory, BillStatusHistory.status_id == latest_sq.c.max_sid)
            .where(
                BillStatusHistory.status == BillStatus.UNPAID,
                Bill.due_date < today,
            )
        ).all()

        for bill in overdue_bills:
            db.add(BillStatusHistory(
                bill_id=bill.bill_id,
                status=BillStatus.OVERDUE,
                is_manual=False,
                changed_by=None,   # system action — not triggered by an admin
            ))

        db.commit()
        return {"marked_overdue": len(overdue_bills)}
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
