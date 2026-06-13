"""
Celery application — the background-job system.

Two processes use this file:
  1) The WORKERS   (do the actual jobs):  celery -A app.workers.celery_app worker -l info
  2) The SCHEDULER (Beat / alarm clock):  celery -A app.workers.celery_app beat   -l info
"""
from celery import Celery

from app.config import settings
from app.workers.beat_schedule import BEAT_SCHEDULE

celery_app = Celery(
    "utility_bills",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
    include=[
        "app.workers.tasks.scraping",
        "app.workers.tasks.ocr",
        "app.workers.tasks.alerts",
        "app.workers.tasks.reports",
        "app.workers.tasks.maintenance",
    ],
)

# Route each kind of task to its own queue so a slow scrape never
# blocks alert processing (see architecture doc, section 10).
celery_app.conf.task_routes = {
    "tasks.scraping.*":    {"queue": "scraping"},
    "tasks.ocr.*":         {"queue": "ocr"},
    "tasks.alerts.*":      {"queue": "alerts"},
    "tasks.reports.*":     {"queue": "reports"},
    "tasks.maintenance.*": {"queue": "maintenance"},
}

# Periodic schedule (the "alarm clock" entries).
celery_app.conf.beat_schedule = BEAT_SCHEDULE
celery_app.conf.timezone = "Asia/Karachi"
