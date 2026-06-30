"""
Scraping tasks.

scrape_account is the main worker: it fetches one bill via Playwright, deduplicates
it by fingerprint, and writes the bill + initial status into the database.

create_monthly_jobs (1st of month, Beat) and retry_pending_jobs (daily, Beat) drive
the scheduled side of this flow — see backend_architecture.md section 12.
"""
import hashlib
import logging
from datetime import datetime, timezone

logger = logging.getLogger(__name__)

from sqlalchemy import func, select

import app.db.base  # noqa: F401 — ensures all ORM models are registered before queries
from app.config import settings
from app.db.models.alert import Alert, AlertSeverity, AlertType
from app.services.alerts import auto_resolve
from app.db.models.bill import Bill, BillStatus, BillStatusHistory
from app.db.models.scraping import (
    ScrapeAttemptStatus,
    ScrapeJob,
    ScrapeJobStatus,
    ScrapeAttempt,
)
from app.db.models.utility import UtilityAccount, UtilityProvider
from app.db.session import SessionLocal
from app.scraping.registry import get_scraper
from app.workers.celery_app import celery_app


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _now() -> datetime:
    """Return the current UTC time as a naive datetime (MySQL-compatible)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _on_failure(db, job: ScrapeJob, attempt: ScrapeAttempt, error: str) -> None:
    """
    Record a failed scrape attempt and update the job status.

    If this was the last allowed attempt, marks the job FAILED and creates
    a SCRAPE_FAILURE alert.  Otherwise marks the job RETRYING so the daily
    retry task will pick it up again.
    """
    attempt.status       = ScrapeAttemptStatus.FAILED
    attempt.finished_at  = _now()
    attempt.error_message = error[:500]

    job.last_error = error[:500]

    if job.attempt_count >= job.max_attempts:
        # No more retries — raise a SCRAPE_FAILURE alert so the team is notified.
        job.status = ScrapeJobStatus.FAILED
        db.add(Alert(
            account_id=job.account_id,
            alert_type=AlertType.SCRAPE_FAILURE,
            severity=AlertSeverity.WARNING,
            entity_type="scrape_job",
            entity_id=str(job.job_id),
            message=(
                f"Scrape job {job.job_id} failed after {job.max_attempts} attempts. "
                f"Last error: {error[:200]}"
            ),
        ))
    else:
        job.status = ScrapeJobStatus.RETRYING


# ---------------------------------------------------------------------------
# Tasks
# ---------------------------------------------------------------------------

@celery_app.task(name="tasks.scraping.create_monthly_jobs")
def create_monthly_jobs():
    """
    1st of month: create one scrape_job row per active utility account, scoped
    to THIS calendar month/year, and enqueue each via Celery.

    Scoping: scheduled_for is stamped with "now", and scrape_account (below)
    rejects any fetched bill whose billing_month/billing_year don't match the
    job's scheduled_for month/year — so a job created this month can never be
    satisfied by an older backlog bill, even if the portal happens to show one.

    Dedup: if a scrape_job already exists for (account, this month) — in ANY
    status, not just active ones — no new job is created. This is what makes
    running this task twice in the same month produce exactly one job per
    active account: the second run sees the first run's jobs and skips them.
    """
    db = SessionLocal()
    try:
        now = _now()
        accounts = db.scalars(
            select(UtilityAccount).where(UtilityAccount.is_active.is_(True))
        ).all()

        created = 0
        skipped = 0
        new_job_ids: list[int] = []
        for acct in accounts:
            already_has_job_this_cycle = db.scalar(
                select(ScrapeJob.job_id).where(
                    ScrapeJob.account_id == acct.account_id,
                    func.year(ScrapeJob.scheduled_for)  == now.year,
                    func.month(ScrapeJob.scheduled_for) == now.month,
                )
            )
            if already_has_job_this_cycle is not None:
                skipped += 1
                continue

            job = ScrapeJob(
                account_id=acct.account_id,
                provider_id=acct.provider_id,
                scheduled_for=now,
                status=ScrapeJobStatus.PENDING,
                max_attempts=settings.SCRAPE_MAX_ATTEMPTS,  # 25 — see architecture §12
            )
            db.add(job)
            db.flush()  # populate job.job_id so it can be referenced below
            new_job_ids.append(job.job_id)
            created += 1

        # Commit BEFORE enqueueing. A worker can pick up a message within
        # milliseconds of it landing on the queue — if we called .delay() while
        # still inside this transaction, a fast worker could try to load the
        # job before this transaction's writes are visible to it, and fail
        # with "not found" even though the row really does exist.
        db.commit()

        for job_id in new_job_ids:
            scrape_account.delay(job_id)

        return {"created": created, "skipped_existing": skipped}
    finally:
        db.close()


@celery_app.task(name="tasks.scraping.retry_pending_jobs")
def retry_pending_jobs():
    """
    Daily: re-queue every account whose THIS-MONTH scrape_job has not yet
    produced a bill (status PENDING or RETRYING).

    Only jobs whose scheduled_for falls in the current calendar month are
    touched — a job from a prior cycle is never re-queued by this task (it
    either already finished, or was already hard-stopped to FAILED by
    scrape_account after max_attempts, which raises a MISSING_BILL alert).
    This is what stops the system from endlessly retrying a months-old job.
    """
    db = SessionLocal()
    try:
        now = _now()
        jobs = db.scalars(
            select(ScrapeJob).where(
                ScrapeJob.status.in_([ScrapeJobStatus.PENDING, ScrapeJobStatus.RETRYING]),
                func.year(ScrapeJob.scheduled_for)  == now.year,
                func.month(ScrapeJob.scheduled_for) == now.month,
            )
        ).all()

        for job in jobs:
            scrape_account.delay(job.job_id)

        return {"requeued": len(jobs)}
    finally:
        db.close()


@celery_app.task(name="tasks.scraping.scrape_account", bind=True)
def scrape_account(self, scrape_job_id: int):
    """
    Fetch one utility account's electricity bill via Playwright.

    Steps:
      1. Load the scrape_job and the linked account + provider.
      2. Mark the job RUNNING, increment attempt_count, open a ScrapeAttempt row.
      3. Call the provider's scraper to fetch and parse the bill page.
      4. On failure: record the error and set job status to RETRYING or FAILED.
      5. On success: compute a SHA-256 fingerprint and skip if already stored.
      6. Insert the new Bill row and an initial UNPAID status history entry.
      7. Commit everything and return a summary dict.

    The bill table is immutable — this task only INSERTs, never UPDATEs bills.
    """
    db = SessionLocal()
    try:
        # ---- 1. Load the job ----
        job: ScrapeJob | None = db.get(ScrapeJob, scrape_job_id)
        if job is None:
            return {"error": f"ScrapeJob {scrape_job_id} not found"}

        # Skip jobs that were already resolved by a previous run.
        if job.status in (ScrapeJobStatus.SUCCESS, ScrapeJobStatus.SKIPPED):
            return {"job_id": scrape_job_id, "status": job.status.value, "skipped": True}

        acct: UtilityAccount    = db.get(UtilityAccount, job.account_id)
        provider: UtilityProvider = db.get(UtilityProvider, job.provider_id)

        if acct is None or provider is None:
            return {"error": f"Account or provider not found for job {scrape_job_id}"}

        # ---- 2. Mark job RUNNING, open a ScrapeAttempt ----
        job.status       = ScrapeJobStatus.RUNNING
        job.attempt_count += 1
        job.worker_id    = self.request.id  # Celery task UUID for debugging

        # Start the attempt row as FAILED; we upgrade it to SUCCESS below if
        # everything goes well.
        attempt = ScrapeAttempt(
            job_id=job.job_id,
            attempt_no=job.attempt_count,
            status=ScrapeAttemptStatus.FAILED,   # overwritten on success
            ocr_used=False,                       # PITC bills are plain HTML text
        )
        db.add(attempt)
        db.flush()  # populate attempt.attempt_id so we can link it to the Bill

        # ---- 3. Fetch and parse the bill ----
        try:
            scraper = get_scraper(provider.ntn)
            result  = scraper.fetch_bill(acct.consumer_no, acct.reference_no)
        except Exception as exc:
            _on_failure(db, job, attempt, str(exc))
            db.commit()
            return {"job_id": scrape_job_id, "status": "FAILED", "error": str(exc)}

        # ---- 4. Validate the parsed result ----
        # These four fields are required to create a valid Bill row.
        required = ("billing_month", "billing_year", "due_date", "amount_payable")
        if any(result.get(k) is None for k in required):
            missing = [k for k in required if result.get(k) is None]
            _on_failure(db, job, attempt, f"Parser returned None for: {missing}")
            db.commit()
            return {"job_id": scrape_job_id, "status": "FAILED", "error": f"Incomplete parse: {missing}"}

        # ---- 4b. Enforce billing-cycle scoping ----
        # This job exists for ONE specific billing cycle — the month/year it was
        # created in (job.scheduled_for). If the portal hands back a bill for any
        # other cycle (e.g. a stale/backlog bill still showing from last month),
        # it is explicitly rejected here rather than stored — we never want to
        # silently accept "whatever the portal happened to return". A mismatch is
        # treated as a soft failure so retry_pending_jobs tries again tomorrow,
        # the same as "bill not generated yet" (architecture §12, step 2).
        expected_year, expected_month = job.scheduled_for.year, job.scheduled_for.month
        if (result["billing_year"], result["billing_month"]) != (expected_year, expected_month):
            _on_failure(
                db, job, attempt,
                f"Portal returned a bill for {result['billing_month']}/{result['billing_year']} "
                f"but this job is scoped to {expected_month}/{expected_year} — "
                f"rejecting (not this cycle's bill).",
            )
            db.commit()
            return {"job_id": scrape_job_id, "status": "FAILED", "error": "Billing cycle mismatch"}

        # ---- 5. Pop non-bill metadata from the result ----
        # portal_status drives the initial BillStatusHistory entry below.
        # _lookup_note records which phone number succeeded (when fallback was needed).
        # gst_no is a PROVIDER-level fact, not a bill field — backfilled below
        # regardless of whether this turns out to be a duplicate bill, since the
        # scrape itself still genuinely succeeded and parsed the provider's GST
        # number either way.
        portal_status = result.pop("portal_status", None)
        lookup_note   = result.pop("_lookup_note", None)
        gst_no        = result.pop("gst_no", None)
        if lookup_note:
            logger.info("Scrape account %s: %s", scrape_job_id, lookup_note)
            attempt.error_message = lookup_note[:500]

        # Backfill the provider's GST registration number the first time we see
        # it on a fetched bill — providers don't have this until a real bill
        # text is parsed, so it's captured here rather than entered manually.
        if gst_no and not provider.gst_no:
            provider.gst_no = gst_no

        # ---- 6. Fingerprint and deduplication ----
        # Build a deterministic identifier from the four fields that uniquely
        # describe a bill.  Two fetches of the same bill produce the same hash.
        fingerprint_input = (
            f"{acct.account_id}"
            f"{result['billing_month']}"
            f"{result['billing_year']}"
            f"{result['due_date']}"
            f"{result['amount_payable']}"
        )
        fingerprint = hashlib.sha256(fingerprint_input.encode()).hexdigest()

        existing_bill = db.scalar(
            select(Bill).where(Bill.bill_fingerprint == fingerprint)
        )
        if existing_bill is not None:
            # We already have this bill — mark the job SKIPPED and exit cleanly.
            # The gst_no backfill above still applies even on this path (it was
            # set on `provider` before this check, and gets committed here).
            job.status          = ScrapeJobStatus.SKIPPED
            attempt.status      = ScrapeAttemptStatus.SUCCESS
            attempt.finished_at = _now()
            db.commit()
            return {
                "job_id": scrape_job_id,
                "status": "SKIPPED",
                "bill_id": existing_bill.bill_id,
                "reason": "Bill already stored (duplicate fingerprint)",
            }

        # ---- 7. Insert the new Bill (immutable — INSERT only, never UPDATE) ----
        bill = Bill(
            account_id=acct.account_id,
            billing_month=result["billing_month"],
            billing_year=result["billing_year"],
            issue_date=result.get("issue_date"),
            due_date=result["due_date"],
            amount_payable=result["amount_payable"],
            amount_after_due=result.get("amount_after_due"),
            units_consumed=result.get("units_consumed"),
            consumer_name=result.get("consumer_name"),
            gst_amount=result.get("gst_amount"),
            income_tax_amount=result.get("income_tax_amount"),
            arrears=result.get("arrears"),
            current_expense=result.get("current_expense"),
            bill_fingerprint=fingerprint,
            source_attempt_id=attempt.attempt_id,
            ocr_confidence=None,
        )
        db.add(bill)
        db.flush()  # populate bill.bill_id so we can reference it below

        # Use the portal-reported status when available (e.g. PTCL shows "Paid" for
        # already-settled bills).  All other providers always start as UNPAID.
        initial_status = (
            BillStatus.PAID if portal_status == "PAID" else BillStatus.UNPAID
        )
        db.add(BillStatusHistory(
            bill_id=bill.bill_id,
            status=initial_status,
            is_manual=False,
            changed_by=None,   # system action — not triggered by an admin
        ))

        # ---- 8. Finalise and commit ----
        job.status          = ScrapeJobStatus.SUCCESS
        attempt.status      = ScrapeAttemptStatus.SUCCESS
        attempt.finished_at = _now()

        # Auto-resolve any OPEN scrape-failure or missing-bill alerts for this job.
        # resolved_by=None = system-resolved (not triggered by a human admin).
        auto_resolve(db, alert_type=AlertType.SCRAPE_FAILURE, entity_type="scrape_job", entity_id=scrape_job_id)
        auto_resolve(db, alert_type=AlertType.MISSING_BILL,   entity_type="scrape_job", entity_id=scrape_job_id)

        db.commit()
        return {"job_id": scrape_job_id, "status": "SUCCESS", "bill_id": bill.bill_id}

    finally:
        db.close()
