"""Report generation tasks (PDF / Excel)."""
from app.workers.celery_app import celery_app


@celery_app.task(name="tasks.reports.generate_report")
def generate_report(report_run_id: int):
    """Generate a requested report and stream it back / log the run."""
    # TODO: implement in reporting phase
    return {"report_run_id": report_run_id, "status": "not_implemented"}
