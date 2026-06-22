"""
Alert detection tasks — runs nightly via Celery Beat (01:30, see beat_schedule.py).

Each of the five detection functions is independent: a crash in one does NOT
prevent the others from running.  All five commit together in one transaction at
the end of run_alert_checks().

Deduplication is handled by services.alerts.upsert_alert — if an OPEN alert for
the same (alert_type, entity_type, entity_id) already exists, it updates the row
in-place rather than creating a duplicate.  Running this task twice produces the
same alert state (idempotent).

Auto-resolve is NOT done here — it fires from the relevant existing flows:
  • Bill marked PAID  → bills.py mark_bill_paid() calls auto_resolve().
  • Scrape succeeds   → scraping.py scrape_account() calls auto_resolve().
"""
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

import app.db.base  # noqa: F401 — registers all ORM models before queries
from app.db.models.alert import AlertSeverity, AlertType
from app.db.models.bill import Bill, BillStatus, BillStatusHistory
from app.db.models.branch import Branch
from app.db.models.scraping import ScrapeJob, ScrapeJobStatus, ScrapeAttempt
from app.db.models.utility import UtilityAccount
from app.db.session import SessionLocal
from app.services.alerts import upsert_alert
from app.workers.celery_app import celery_app


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _today() -> date:
    return datetime.now(timezone.utc).date()


# ---------------------------------------------------------------------------
# 1. Overdue bills
# ---------------------------------------------------------------------------

def _check_overdue_bills(db: Session) -> dict:
    """
    Detect bills whose latest status_history entry is OVERDUE.

    Severity:
      CRITICAL — overdue for 15+ days (payment window long past)
      WARNING  — overdue for fewer than 15 days
    """
    # Latest-status subquery: same pattern used throughout the bills API.
    latest_sq = (
        select(
            BillStatusHistory.bill_id,
            func.max(BillStatusHistory.status_id).label("max_sid"),
        )
        .group_by(BillStatusHistory.bill_id)
        .subquery()
    )

    rows = db.execute(
        select(Bill, UtilityAccount, Branch)
        .join(latest_sq, Bill.bill_id == latest_sq.c.bill_id)
        .join(BillStatusHistory, BillStatusHistory.status_id == latest_sq.c.max_sid)
        .join(UtilityAccount, Bill.account_id == UtilityAccount.account_id)
        .join(Branch, UtilityAccount.branch_id == Branch.branch_id)
        .where(BillStatusHistory.status == BillStatus.OVERDUE)
    ).all()

    today = _today()
    created = updated = 0
    for bill, acct, branch in rows:
        days_overdue = (today - bill.due_date).days
        severity = AlertSeverity.CRITICAL if days_overdue >= 15 else AlertSeverity.WARNING
        message = (
            f"Bill for account {acct.consumer_no} (Branch: {branch.branch_name}) "
            f"is overdue by {days_overdue} day(s). "
            f"Amount payable: Rs.{bill.amount_payable:,.2f}."
        )
        _, is_new = upsert_alert(
            db,
            alert_type  = AlertType.OVERDUE_BILL,
            severity    = severity,
            message     = message,
            entity_type = "bill",
            entity_id   = bill.bill_id,
            account_id  = acct.account_id,
            branch_id   = branch.branch_id,
        )
        if is_new:
            created += 1
        else:
            updated += 1

    return {"created": created, "updated": updated}


# ---------------------------------------------------------------------------
# 2. Missing bills
# ---------------------------------------------------------------------------

def _check_missing_bills(db: Session) -> dict:
    """
    Detect jobs that exhausted all retries and produced no bill.

    A 'missing bill' is a FAILED scrape_job (attempt_count >= max_attempts) where
    NONE of the job's scrape_attempts successfully resulted in a bill row (i.e., no
    bill.source_attempt_id points to any attempt of this job).

    Severity: CRITICAL — data is permanently absent for this billing cycle.
    """
    # Subquery: job_ids that DO have at least one linked bill (via source_attempt_id)
    jobs_with_bills_sq = (
        select(ScrapeAttempt.job_id)
        .join(Bill, Bill.source_attempt_id == ScrapeAttempt.attempt_id)
        .distinct()
        .subquery()
    )

    rows = db.execute(
        select(ScrapeJob, UtilityAccount, Branch)
        .join(UtilityAccount, ScrapeJob.account_id == UtilityAccount.account_id)
        .join(Branch, UtilityAccount.branch_id == Branch.branch_id)
        .where(
            ScrapeJob.status        == ScrapeJobStatus.FAILED,
            ScrapeJob.attempt_count >= ScrapeJob.max_attempts,
            # Exclude jobs that DID produce a bill (shouldn't happen for FAILED jobs,
            # but handles edge cases like a bill being added manually afterward).
            ScrapeJob.job_id.not_in(select(jobs_with_bills_sq.c.job_id)),
        )
    ).all()

    created = updated = 0
    for job, acct, branch in rows:
        message = (
            f"No bill retrieved for account {acct.consumer_no} "
            f"(Branch: {branch.branch_name}) after {job.attempt_count} attempt(s). "
            f"Last error: {job.last_error or 'unknown'}."
        )
        _, is_new = upsert_alert(
            db,
            alert_type  = AlertType.MISSING_BILL,
            severity    = AlertSeverity.CRITICAL,
            message     = message,
            entity_type = "scrape_job",
            entity_id   = job.job_id,
            account_id  = acct.account_id,
            branch_id   = branch.branch_id,
        )
        if is_new:
            created += 1
        else:
            updated += 1

    return {"created": created, "updated": updated}


# ---------------------------------------------------------------------------
# 3. Scrape failures
# ---------------------------------------------------------------------------

def _check_scrape_failures(db: Session) -> dict:
    """
    Detect scrape jobs in a failure state.

    CRITICAL: status=FAILED (all retries exhausted — no more chances)
    WARNING:  status=RETRYING (at least one attempt failed; retries remain)

    The inline _on_failure() in scraping.py already fires a SCRAPE_FAILURE alert
    when max_attempts is hit, so this function primarily catches any missed cases.
    upsert_alert's dedup logic prevents any duplicates.
    """
    rows = db.execute(
        select(ScrapeJob, UtilityAccount, Branch)
        .join(UtilityAccount, ScrapeJob.account_id == UtilityAccount.account_id)
        .join(Branch, UtilityAccount.branch_id == Branch.branch_id)
        .where(ScrapeJob.status.in_([ScrapeJobStatus.FAILED, ScrapeJobStatus.RETRYING]))
    ).all()

    created = updated = 0
    for job, acct, branch in rows:
        if job.status == ScrapeJobStatus.FAILED:
            severity    = AlertSeverity.CRITICAL
            status_desc = f"failed after {job.attempt_count} attempt(s) — no retries left"
        else:
            severity    = AlertSeverity.WARNING
            status_desc = f"attempt {job.attempt_count}/{job.max_attempts} failed — retrying"

        message = (
            f"Scrape job for account {acct.consumer_no} (Branch: {branch.branch_name}) "
            f"{status_desc}. Last error: {job.last_error or 'unknown'}."
        )
        _, is_new = upsert_alert(
            db,
            alert_type  = AlertType.SCRAPE_FAILURE,
            severity    = severity,
            message     = message,
            entity_type = "scrape_job",
            entity_id   = job.job_id,
            account_id  = acct.account_id,
            branch_id   = branch.branch_id,
        )
        if is_new:
            created += 1
        else:
            updated += 1

    return {"created": created, "updated": updated}


# ---------------------------------------------------------------------------
# 4. Abnormal bill spikes
# ---------------------------------------------------------------------------

def _check_abnormal_spikes(db: Session) -> dict:
    """
    Detect bills where amount_payable is >50% above the account's 3-bill rolling average.

    Only looks at bills created in the last 7 days (since the last nightly run).
    Skips accounts with fewer than 3 prior bills — not enough history for a baseline.

    Batch strategy (no N+1):
      1. Fetch recent bills + account/branch in one query.
      2. Collect unique account IDs, then fetch ALL bills for those accounts in one query.
      3. Do spike math in Python.

    Severity: WARNING — requires human review; a spike may be legitimate.
    """
    cutoff = _now() - timedelta(days=7)

    recent_rows = db.execute(
        select(Bill, UtilityAccount, Branch)
        .join(UtilityAccount, Bill.account_id == UtilityAccount.account_id)
        .join(Branch, UtilityAccount.branch_id == Branch.branch_id)
        .where(Bill.created_at >= cutoff)
        .order_by(Bill.account_id, Bill.bill_id)
    ).all()

    if not recent_rows:
        return {"created": 0, "updated": 0}

    recent_account_ids = list({row.UtilityAccount.account_id for row in recent_rows})
    recent_bill_ids    = {row.Bill.bill_id for row in recent_rows}

    # All bills for the affected accounts — one batch query avoids N+1.
    all_bills = db.scalars(
        select(Bill)
        .where(Bill.account_id.in_(recent_account_ids))
        .order_by(Bill.account_id, Bill.bill_id)
    ).all()

    bills_by_account: dict[int, list[Bill]] = defaultdict(list)
    for bill in all_bills:
        bills_by_account[bill.account_id].append(bill)  # already sorted by bill_id asc

    acct_meta: dict[int, tuple] = {
        row.UtilityAccount.account_id: (row.UtilityAccount, row.Branch)
        for row in recent_rows
    }

    created = updated = 0
    for bill in all_bills:
        if bill.bill_id not in recent_bill_ids:
            continue  # not a recent bill — skip

        prior = [b for b in bills_by_account[bill.account_id] if b.bill_id < bill.bill_id]

        if len(prior) < 3:
            continue  # not enough history for a reliable baseline

        last_3_amounts = [float(b.amount_payable) for b in prior[-3:]]
        avg = sum(last_3_amounts) / 3

        if avg > 0 and float(bill.amount_payable) > 1.5 * avg:
            acct, branch = acct_meta.get(bill.account_id, (None, None))
            pct = round((float(bill.amount_payable) / avg - 1) * 100)
            message = (
                f"Bill for account {acct.consumer_no if acct else bill.account_id} "
                f"(Branch: {branch.branch_name if branch else '—'}) shows a "
                f"{pct}% spike — Rs.{bill.amount_payable:,.2f} vs 3-bill avg Rs.{avg:,.2f}."
            )
            _, is_new = upsert_alert(
                db,
                alert_type  = AlertType.ABNORMAL_SPIKE,
                severity    = AlertSeverity.WARNING,
                message     = message,
                entity_type = "bill",
                entity_id   = bill.bill_id,
                account_id  = acct.account_id if acct else None,
                branch_id   = branch.branch_id if branch else None,
            )
            if is_new:
                created += 1
            else:
                updated += 1

    return {"created": created, "updated": updated}


# ---------------------------------------------------------------------------
# 5. Unusual arrears
# ---------------------------------------------------------------------------

def _check_unusual_arrears(db: Session) -> dict:
    """
    Detect accounts whose latest bill shows arrears > 0 when the previous bill had none.

    Uses a window function (row_number) to rank bills per account by bill_id DESC so
    rank-1 is the latest and rank-2 is the second-latest.  Then self-joins to compare.

    Two queries total (no N+1):
      1. Window query returns (account_id, latest_arrears) for triggered accounts.
      2. One batch query fetches UtilityAccount + Branch for those account IDs.

    Severity: WARNING — may reflect a legitimate change; needs human verification.
    """
    ranked_sq = (
        select(
            Bill.account_id,
            Bill.arrears,
            func.row_number().over(
                partition_by=Bill.account_id,
                order_by=Bill.bill_id.desc(),
            ).label("rn"),
        )
        .subquery()
    )

    latest_sq = (
        select(
            ranked_sq.c.account_id,
            ranked_sq.c.arrears.label("latest_arrears"),
        )
        .where(ranked_sq.c.rn == 1)
        .subquery()
    )

    prev_sq = (
        select(
            ranked_sq.c.account_id,
            ranked_sq.c.arrears.label("prev_arrears"),
        )
        .where(ranked_sq.c.rn == 2)
        .subquery()
    )

    trigger_rows = db.execute(
        select(latest_sq.c.account_id, latest_sq.c.latest_arrears)
        .join(prev_sq, latest_sq.c.account_id == prev_sq.c.account_id)
        .where(
            latest_sq.c.latest_arrears > 0,
            or_(prev_sq.c.prev_arrears.is_(None), prev_sq.c.prev_arrears == 0),
        )
    ).all()

    if not trigger_rows:
        return {"created": 0, "updated": 0}

    arrears_map  = {row.account_id: row.latest_arrears for row in trigger_rows}
    account_ids  = list(arrears_map.keys())

    acct_rows = db.execute(
        select(UtilityAccount, Branch)
        .join(Branch, UtilityAccount.branch_id == Branch.branch_id)
        .where(UtilityAccount.account_id.in_(account_ids))
    ).all()

    created = updated = 0
    for acct, branch in acct_rows:
        arrears_val = float(arrears_map[acct.account_id])
        message = (
            f"Account {acct.consumer_no} (Branch: {branch.branch_name}) has new arrears of "
            f"Rs.{arrears_val:,.2f} — previous bill showed no arrears."
        )
        _, is_new = upsert_alert(
            db,
            alert_type  = AlertType.UNUSUAL_ARREARS,
            severity    = AlertSeverity.WARNING,
            message     = message,
            entity_type = "account",
            entity_id   = acct.account_id,
            account_id  = acct.account_id,
            branch_id   = branch.branch_id,
        )
        if is_new:
            created += 1
        else:
            updated += 1

    return {"created": created, "updated": updated}


# ---------------------------------------------------------------------------
# Main entry point
# ---------------------------------------------------------------------------

@celery_app.task(name="tasks.alerts.run_alert_checks")
def run_alert_checks() -> dict:
    """
    Run all five alert detection checks and persist results in one transaction.

    Already scheduled nightly at 01:30 in beat_schedule.py.

    Idempotent: running twice in a row produces the same alert state — the
    second run updates existing OPEN alerts rather than creating duplicates.
    """
    db = SessionLocal()
    results: dict[str, dict] = {}
    try:
        results["overdue_bills"]   = _check_overdue_bills(db)
        results["missing_bills"]   = _check_missing_bills(db)
        results["scrape_failures"] = _check_scrape_failures(db)
        results["abnormal_spikes"] = _check_abnormal_spikes(db)
        results["unusual_arrears"] = _check_unusual_arrears(db)
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()

    total_created = sum(v["created"] for v in results.values())
    total_updated = sum(v["updated"] for v in results.values())
    return {
        "alerts_raised":  total_created,
        "alerts_updated": total_updated,
        "by_check": results,
    }
