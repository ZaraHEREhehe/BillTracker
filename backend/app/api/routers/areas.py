"""
Areas API — read-only list of the bank's organisational hierarchy areas.

GET /areas/   returns every area with its parent region.
              Supports optional ?region_id= filter.

All endpoints require a valid JWT (Bearer token).
"""
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db
from app.db.models.branch import Area, Region
from app.db.models.system import AdminUser

router = APIRouter(tags=["areas"])


class AreaOut(BaseModel):
    area_id:     int
    area_name:   str
    region_id:   int
    region_desc: str


@router.get("/", response_model=list[AreaOut])
def list_areas(
    region_id: int | None = Query(default=None, description="Filter by region"),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> list[AreaOut]:
    """
    Return all areas with their parent region, ordered by region then area name.
    """
    query = (
        select(Area, Region)
        .join(Region, Area.region_id == Region.region_id)
        .order_by(Region.region_id, Area.area_name)
    )

    if region_id is not None:
        query = query.where(Area.region_id == region_id)

    rows = db.execute(query).all()

    return [
        AreaOut(
            area_id=a.area_id,
            area_name=a.area_name,
            region_id=r.region_id,
            region_desc=r.region_desc,
        )
        for a, r in rows
    ]
