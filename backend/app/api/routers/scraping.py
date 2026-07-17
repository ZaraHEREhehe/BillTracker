"""
Scraping management API — manual trigger, job monitor, and retry.

POST /scraping/trigger/{account_id}   create a job and send it to Celery now
GET  /scraping/jobs                   paginated job list with filters
GET  /scraping/jobs/{job_id}          inspect a job's status and attempt history
POST /scraping/jobs/{job_id}/retry    re-queue a FAILED or RETRYING job
GET  /scraping/summary                health-at-a-glance counts for the monitor page

All endpoints require authentication (SUPER_ADMIN or ADMIN).
"""
from datetime import datetime, date, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db, require_admin_or_above
from app.config import settings
from app.db.models.scraping import ScrapeAttempt, ScrapeJob, ScrapeJobStatus
from app.db.models.system import AdminUser
from app.db.models.utility import UtilityAccount, UtilityProvider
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
    is_claimed:    bool          # True when a worker has picked up the job
    scheduled_for: datetime
    created_at:    datetime
    updated_at:    datetime
    attempts:      list[ScrapeAttemptOut]


class TriggerResponse(BaseModel):
    """Returned immediately after a manual trigger."""
    job_id:    int
    task_id:   str
    detail:    str


class ScrapeJobListItem(BaseModel):
    """Slim view of a scrape job used in the monitor list."""
    job_id:        int
    account_id:    int
    consumer_no:   str | None
    provider_id:   int
    provider_name: str | None
    status:        str
    attempt_count: int
    max_attempts:  int
    last_error:    str | None
    scheduled_for: datetime
    updated_at:    datetime


class ScrapeJobsPage(BaseModel):
    items: list[ScrapeJobListItem]
    total: int


class ScrapingSummary(BaseModel):
    succeeded_today: int
    failed:          int
    retrying:        int
    running:         int
    pending:         int


class RetryResponse(BaseModel):
    job_id:  int
    task_id: str
    detail:  str


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.post("/trigger/{account_id}", response_model=TriggerResponse, status_code=status.HTTP_202_ACCEPTED)
def trigger_scrape(
    account_id: int,
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(require_admin_or_above),
) -> TriggerResponse:
    """
    Manually trigger an immediate bill scrape for one utility account.
    Requires ADMIN or SUPER_ADMIN role (M-01).

    Returns 409 if a PENDING or RUNNING job already exists for this account (M-07).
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

    # Deduplication guard: reject if an active job already exists (M-07).
    existing = db.scalar(
        select(ScrapeJob)
        .where(ScrapeJob.account_id == account_id)
        .where(ScrapeJob.status.in_([ScrapeJobStatus.PENDING, ScrapeJobStatus.RUNNING]))
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A job is already active for account {account_id} (job_id={existing.job_id}). "
                   "Poll /scraping/jobs/{job_id} for its status.",
        )

    # Create the job row.  scheduled_for = now because this is an on-demand trigger.
    # max_attempts must be set explicitly from config — otherwise the row falls back
    # to the column default and a manually-triggered job would show a different
    # retry budget (x/3) than a scheduled one (x/25) in the monitor.
    job = ScrapeJob(
        account_id=account_id,
        provider_id=acct.provider_id,
        scheduled_for=datetime.utcnow(),
        status=ScrapeJobStatus.PENDING,
        max_attempts=settings.SCRAPE_MAX_ATTEMPTS,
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
        is_claimed=job.worker_id is not None,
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


@router.get("/summary", response_model=ScrapingSummary)
def get_scraping_summary(
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> ScrapingSummary:
    """
    Health-at-a-glance counts for the Scraping monitor page.

    succeeded_today is restricted to jobs that finished successfully today (UTC).
    All other counts are total across all time (i.e., currently in that state).
    """
    today_start = datetime.combine(date.today(), datetime.min.time())

    def _count(where_clause) -> int:
        return db.scalar(
            select(func.count(ScrapeJob.job_id)).where(where_clause)
        ) or 0

    return ScrapingSummary(
        succeeded_today=_count(
            (ScrapeJob.status == ScrapeJobStatus.SUCCESS) &
            (ScrapeJob.updated_at >= today_start)
        ),
        failed=_count(ScrapeJob.status == ScrapeJobStatus.FAILED),
        retrying=_count(ScrapeJob.status == ScrapeJobStatus.RETRYING),
        running=_count(ScrapeJob.status == ScrapeJobStatus.RUNNING),
        pending=_count(ScrapeJob.status == ScrapeJobStatus.PENDING),
    )


@router.get("/jobs", response_model=ScrapeJobsPage)
def list_scrape_jobs(
    job_status:   ScrapeJobStatus | None  = Query(default=None, alias="status"),
    provider_id:  int | None              = Query(default=None),
    statuses:     list[ScrapeJobStatus]   = Query(default=[]),
    provider_ids: list[int]               = Query(default=[]),
    date_from:    datetime | None         = Query(default=None),
    date_to:      datetime | None         = Query(default=None),
    search:       str | None              = Query(default=None),
    limit:        int                     = Query(default=50, ge=1, le=200),
    offset:       int                     = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> ScrapeJobsPage:
    """
    Paginated, filterable list of scrape jobs for the monitor page.

    Joins to UtilityAccount (for consumer_no) and UtilityProvider (for provider_name).
    `search` matches on consumer number or provider name (case-insensitive).
    Default sort: most recently updated first.
    """
    base = (
        select(ScrapeJob, UtilityAccount, UtilityProvider)
        .outerjoin(UtilityAccount, ScrapeJob.account_id == UtilityAccount.account_id)
        .outerjoin(UtilityProvider, ScrapeJob.provider_id == UtilityProvider.provider_id)
    )

    where = []
    if statuses:
        where.append(ScrapeJob.status.in_(statuses))
    elif job_status is not None:
        where.append(ScrapeJob.status == job_status)

    if provider_ids:
        where.append(ScrapeJob.provider_id.in_(provider_ids))
    elif provider_id is not None:
        where.append(ScrapeJob.provider_id == provider_id)

    if date_from is not None: where.append(ScrapeJob.updated_at >= date_from)
    if date_to   is not None: where.append(ScrapeJob.updated_at <= date_to)

    if search:
        like = f"%{search.strip()}%"
        where.append(or_(
            UtilityAccount.consumer_no.ilike(like),
            UtilityProvider.provider_name.ilike(like),
        ))

    # Count query mirrors the same joins so a `search` on either table resolves.
    count_q = (
        select(func.count(ScrapeJob.job_id))
        .outerjoin(UtilityAccount, ScrapeJob.account_id == UtilityAccount.account_id)
        .outerjoin(UtilityProvider, ScrapeJob.provider_id == UtilityProvider.provider_id)
    )
    for w in where:
        count_q = count_q.where(w)
    total = db.scalar(count_q) or 0

    items_q = base
    for w in where:
        items_q = items_q.where(w)
    items_q = items_q.order_by(ScrapeJob.updated_at.desc()).limit(limit).offset(offset)

    rows = db.execute(items_q).all()
    items = [
        ScrapeJobListItem(
            job_id        = job.job_id,
            account_id    = job.account_id,
            consumer_no   = acct.consumer_no if acct else None,
            provider_id   = job.provider_id,
            provider_name = prov.provider_name if prov else None,
            status        = job.status.value,
            attempt_count = job.attempt_count,
            max_attempts  = job.max_attempts,
            last_error    = job.last_error,
            scheduled_for = job.scheduled_for,
            updated_at    = job.updated_at,
        )
        for job, acct, prov in rows
    ]
    return ScrapeJobsPage(items=items, total=total)


@router.post("/jobs/{job_id}/retry", response_model=RetryResponse, status_code=status.HTTP_202_ACCEPTED)
def retry_job(
    job_id: int,
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(require_admin_or_above),
) -> RetryResponse:
    """
    Re-queue a FAILED or RETRYING scrape job immediately.

    Resets the job status to PENDING and clears last_error, then dispatches
    the Celery task right away.  Returns 409 if the job is not in a retryable state.
    """
    job: ScrapeJob | None = db.get(ScrapeJob, job_id)
    if job is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND,
                            detail=f"ScrapeJob {job_id} not found")

    if job.status not in (ScrapeJobStatus.FAILED, ScrapeJobStatus.RETRYING):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Job {job_id} is {job.status.value} — only FAILED or RETRYING jobs can be retried",
        )

    job.status     = ScrapeJobStatus.PENDING
    job.last_error = None
    db.commit()

    task = scrape_account.delay(job_id)

    return RetryResponse(
        job_id=job_id,
        task_id=task.id,
        detail=f"Job {job_id} re-queued. Poll /scraping/jobs/{job_id} for status.",
    )
