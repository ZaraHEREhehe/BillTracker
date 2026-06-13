"""Alert detection tasks."""
from app.workers.celery_app import celery_app


@celery_app.task(name="tasks.alerts.run_alert_checks")
def run_alert_checks():
    """Detect overdue, missing, abnormal-spike, and scrape-failure conditions."""
    # TODO: implement in alerting phase
    return {"alerts_raised": 0}
