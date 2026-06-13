"""Maintenance tasks: status sweeps, archiving, metric capture."""
from app.workers.celery_app import celery_app


@celery_app.task(name="tasks.maintenance.mark_overdue_bills")
def mark_overdue_bills():
    """Nightly: any UNPAID bill whose due_date has passed becomes OVERDUE."""
    # TODO: implement in bill-lifecycle phase
    return {"marked_overdue": 0}
