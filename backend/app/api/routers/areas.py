"""
Areas API — read-only list of the bank's organisational hierarchy areas.

GET /areas/regions  — all regions (public, used in access-request form)
GET /areas/         — every area with its parent region

All data endpoints require a valid JWT except /regions which is public
(needed in the Login page's Request Access form before any token exists).
"""
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db, get_region_scope
from app.db.models.branch import Area, Region
from app.db.models.system import AdminUser

router = APIRouter(tags=["areas"])


class RegionOut(BaseModel):
    region_id:   int
    region_desc: str


class AreaOut(BaseModel):
    area_id:     int
    area_name:   str
    region_id:   int
    region_desc: str


@router.get("/regions", response_model=list[RegionOut])
def list_regions(db: Session = Depends(get_db)) -> list[RegionOut]:
    """
    Public — no auth required.
    Used by the Login page's Request Access form so Regional User applicants
    can select their region before they have an account.
    """
    rows = db.scalars(select(Region).order_by(Region.region_desc)).all()
    return [RegionOut(region_id=r.region_id, region_desc=r.region_desc) for r in rows]


@router.get("/", response_model=list[AreaOut])
def list_areas(
    region_id: int | None = Query(default=None, description="Filter by region"),
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
    _region_scope: int | None = Depends(get_region_scope),
) -> list[AreaOut]:
    """
    Return all areas with their parent region, ordered by region then area name.
    Regional Users are automatically scoped to their assigned region.
    """
    query = (
        select(Area, Region)
        .join(Region, Area.region_id == Region.region_id)
        .order_by(Region.region_id, Area.area_name)
    )

    effective_region_id = _region_scope if _region_scope is not None else region_id
    if effective_region_id is not None:
        query = query.where(Area.region_id == effective_region_id)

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
