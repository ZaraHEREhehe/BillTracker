"""
Providers API — read-only list of utility providers (DISCOs, gas companies, etc.).
GET /providers/  returns every active provider with its utility type.
All endpoints require a valid JWT.
"""
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db
from app.db.models.system import AdminUser
from app.db.models.utility import UtilityProvider, UtilityType

router = APIRouter(tags=["providers"])


class ProviderOut(BaseModel):
    provider_id: int
    provider_name: str
    utility_type: str
    gst_no: str | None
    ntn: str | None


@router.get("/", response_model=list[ProviderOut])
def list_providers(
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> list[ProviderOut]:
    """Return all active utility providers ordered by utility type then name."""
    rows = db.execute(
        select(UtilityProvider, UtilityType)
        .join(UtilityType, UtilityProvider.utility_type_id == UtilityType.utility_type_id)
        .where(UtilityProvider.is_active.is_(True))
        .order_by(UtilityType.type_name, UtilityProvider.provider_name)
    ).all()

    return [
        ProviderOut(
            provider_id=p.provider_id,
            provider_name=p.provider_name,
            utility_type=t.type_name,
            gst_no=p.gst_no,
            ntn=p.ntn,
        )
        for p, t in rows
    ]
