"""
Scraping tasks.

scrape_account is the main worker: it fetches one bill via Playwright, deduplicates
it by fingerprint, and writes the bill + initial status into the database.

create_monthly_jobs and retry_pending_jobs are Beat-driven stubs — not yet implemented.
"""
import hashlib
import logging
from datetime import datetime, timezone

logger = logging.getLogger(__name__)

from sqlalchemy import select

import app.db.base  # noqa: F401 — ensures all ORM models are registered before queries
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
    """1st of month: create one scrape_job row per active utility account."""
    # TODO: implement in automation phase
    return {"created": 0}


@celery_app.task(name="tasks.scraping.retry_pending_jobs")
def retry_pending_jobs():
    """Daily: re-queue accounts whose bill has not been fetched yet."""
    # TODO: implement in automation phase
    return {"retried": 0}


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

        # ---- 5. Fingerprint and deduplication ----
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

        # ---- 6. Insert the new Bill (immutable — INSERT only, never UPDATE) ----
        # Pop PTCL-specific metadata before constructing the Bill row.
        # portal_status drives the initial BillStatusHistory entry below.
        # _lookup_note records which phone number succeeded (when fallback was needed).
        portal_status = result.pop("portal_status", None)
        lookup_note   = result.pop("_lookup_note", None)
        if lookup_note:
            logger.info("Scrape account %s: %s", scrape_job_id, lookup_note)
            attempt.error_message = lookup_note[:500]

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

        # ---- 7. Finalise and commit ----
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
