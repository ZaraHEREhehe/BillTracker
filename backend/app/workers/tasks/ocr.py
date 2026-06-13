"""OCR tasks — engine chosen in the OCR strategy deliverable."""
from app.workers.celery_app import celery_app


@celery_app.task(name="tasks.ocr.extract_fields")
def extract_fields(document_ref: str):
    """Extract amount, due date, etc. from a fetched bill document."""
    # TODO: implement in OCR phase
    return {"status": "not_implemented"}
