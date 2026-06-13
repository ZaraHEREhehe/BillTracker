"""
The schedule Beat follows. Each entry says: run THIS task on THIS cadence.

Decided scheduling logic:
  * On the 1st of every month  -> create scrape jobs for all active accounts.
  * Every day                  -> retry accounts whose bill is not yet fetched.
  * Every night                -> flip overdue bills, run alert checks.
"""
from celery.schedules import crontab

BEAT_SCHEDULE = {
    # 1st of every month at 02:00 -> enqueue a scrape job per active account
    "monthly-create-scrape-jobs": {
        "task": "tasks.scraping.create_monthly_jobs",
        "schedule": crontab(day_of_month=1, hour=2, minute=0),
    },

    # Every day at 06:00 -> retry accounts still waiting for their bill
    "daily-retry-pending-scrapes": {
        "task": "tasks.scraping.retry_pending_jobs",
        "schedule": crontab(hour=6, minute=0),
    },

    # Every night at 01:00 -> mark unpaid+past-due bills as OVERDUE
    "nightly-mark-overdue": {
        "task": "tasks.maintenance.mark_overdue_bills",
        "schedule": crontab(hour=1, minute=0),
    },

    # Every night at 01:30 -> run alert detection (missing bills, spikes...)
    "nightly-run-alerts": {
        "task": "tasks.alerts.run_alert_checks",
        "schedule": crontab(hour=1, minute=30),
    },
}
