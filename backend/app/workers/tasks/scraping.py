"""
Scraping tasks. The real logic is built in the automation deliverable.
These stubs define the task names Beat refers to.
"""
from app.workers.celery_app import celery_app


@celery_app.task(name="tasks.scraping.create_monthly_jobs")
def create_monthly_jobs():
    """1st of month: create one scrape_job row per active utility account."""
    # TODO: implement in automation phase
    return {"created": 0}


@celery_app.task(name="tasks.scraping.retry_pending_jobs")
def retry_pending_jobs():
    """Daily: retry accounts whose bill has not been fetched yet."""
    # TODO: implement in automation phase
    return {"retried": 0}


@celery_app.task(name="tasks.scraping.scrape_account")
def scrape_account(scrape_job_id: int):
    """Fetch one account's bill via Playwright, hand off to OCR, save bill."""
    # TODO: implement in automation phase
    return {"job_id": scrape_job_id, "status": "not_implemented"}
