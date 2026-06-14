"""
Scraping management API — manual trigger and job status inspection.

POST /scraping/trigger/{account_id}  create a job and send it to Celery now
GET  /scraping/jobs/{job_id}         inspect a job's status and attempt history

All endpoints require authentication.
"""
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db
from app.db.models.scraping import ScrapeAttempt, ScrapeJob, ScrapeJobStatus
from app.db.models.system import AdminUser
from app.db.models.utility import UtilityAccount
from app.workers.tasks.scraping import scrape_account

router = APIRouter(tags=["scraping"])


# ---------------------------------------------------------------------------
# Response schemas
# ---------------------------------------------------------------------------

class ScrapeAttemptOut(BaseModel):
    """One row from scrape_attempt."""
    attempt_id:    int
    job_id:        int
    attempt_no:    int
    started_at:    datetime
    finished_at:   datetime | None
    status:        str
    ocr_used:      bool
    error_message: str | None


class ScrapeJobOut(BaseModel):
    """One scrape_job row with its full attempt history."""
    job_id:        int
    account_id:    int
    provider_id:   int
    status:        str
    attempt_count: int
    max_attempts:  int
    last_error:    str | None
    worker_id:     str | None
    scheduled_for: datetime
    created_at:    datetime
    updated_at:    datetime
    attempts:      list[ScrapeAttemptOut]


class TriggerResponse(BaseModel):
    """Returned immediately after a manual trigger."""
    job_id:    int
    task_id:   str
    detail:    str


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post("/trigger/{account_id}", response_model=TriggerResponse, status_code=status.HTTP_202_ACCEPTED)
def trigger_scrape(
    account_id: int,
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> TriggerResponse:
    """
    Manually trigger an immediate bill scrape for one utility account.

    Creates a scrape_job row in PENDING status and dispatches the Celery task
    right away using .delay().  The endpoint returns as soon as the task is
    queued — it does NOT wait for the scrape to finish.

    Use GET /scraping/jobs/{job_id} to poll the result.
    """
    # Verify the account exists before creating any DB rows.
    acct: UtilityAccount | None = db.get(UtilityAccount, account_id)
    if acct is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Account {account_id} not found",
        )

    # Create the job row.  scheduled_for = now because this is an on-demand trigger.
    job = ScrapeJob(
        account_id=account_id,
        provider_id=acct.provider_id,
        scheduled_for=datetime.utcnow(),
        status=ScrapeJobStatus.PENDING,
    )
    db.add(job)
    db.commit()

    # Send the job to Celery immediately.  .delay() is non-blocking — it puts
    # the task on the Redis queue and returns a task handle instantly.
    task = scrape_account.delay(job.job_id)

    return TriggerResponse(
        job_id=job.job_id,
        task_id=task.id,
        detail=f"Scrape queued for account {account_id}. Poll /scraping/jobs/{job.job_id} for status.",
    )


@router.get("/jobs/{job_id}", response_model=ScrapeJobOut)
def get_job(
    job_id: int,
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> ScrapeJobOut:
    """
    Return the current status of a scrape job plus its full attempt history.

    Returns 404 if the job does not exist.
    """
    job: ScrapeJob | None = db.get(ScrapeJob, job_id)
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"ScrapeJob {job_id} not found",
        )

    # Load attempts ordered by attempt number so the history reads chronologically.
    attempts = db.scalars(
        select(ScrapeAttempt)
        .where(ScrapeAttempt.job_id == job_id)
        .order_by(ScrapeAttempt.attempt_no)
    ).all()

    return ScrapeJobOut(
        job_id=job.job_id,
        account_id=job.account_id,
        provider_id=job.provider_id,
        status=job.status.value,
        attempt_count=job.attempt_count,
        max_attempts=job.max_attempts,
        last_error=job.last_error,
        worker_id=job.worker_id,
        scheduled_for=job.scheduled_for,
        created_at=job.created_at,
        updated_at=job.updated_at,
        attempts=[
            ScrapeAttemptOut(
                attempt_id=a.attempt_id,
                job_id=a.job_id,
                attempt_no=a.attempt_no,
                started_at=a.started_at,
                finished_at=a.finished_at,
                status=a.status.value,
                ocr_used=a.ocr_used,
                error_message=a.error_message,
            )
            for a in attempts
        ],
    )
