"""
Health-check endpoint. Proves the app is running and can reach the database.
Visit http://localhost:8000/health after starting the server.
"""
from fastapi import APIRouter, Depends
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin
from app.db.models.system import AdminUser
from app.db.session import get_db
from app.db.models.geography import Province
from app.db.models.branch import Branch
from app.db.models.utility import UtilityProvider, UtilityAccount
from app.db.models.bill import Bill

router = APIRouter()


@router.get("/health")
def health(db: Session = Depends(get_db)):
    db_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        db_ok = False
    return {"status": "ok", "database": "connected" if db_ok else "unreachable"}


@router.get("/db-check")
def db_check(
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
):
    counts = {}
    for label, model in [
        ("province", Province),
        ("branch", Branch),
        ("utility_provider", UtilityProvider),
        ("utility_account", UtilityAccount),
        ("bill", Bill),
    ]:
        counts[label] = db.scalar(select(func.count()).select_from(model))
    return {"status": "ok", "row_counts": counts}
