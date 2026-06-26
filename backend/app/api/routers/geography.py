"""
Geography reference data — cities lookup for the Add Branch form.

GET /cities/  returns every city with its district name, ordered
              alphabetically.  Used to populate the City dropdown
              when creating or bulk-importing a branch.

All endpoints require a valid JWT (Bearer token).
"""
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_admin, get_db
from app.db.models.geography import City, District, Tehsil
from app.db.models.system import AdminUser

router = APIRouter(tags=["geography"])


class CityOut(BaseModel):
    city_id: int
    city_name: str
    district_name: str


@router.get("/cities/", response_model=list[CityOut])
def list_cities(
    db: Session = Depends(get_db),
    _admin: AdminUser = Depends(get_current_admin),
) -> list[CityOut]:
    """
    Return all cities with their district name, ordered by district then city.
    Used to populate the City dropdown when creating a new branch.
    """
    rows = db.execute(
        select(City, Tehsil, District)
        .join(Tehsil, City.tehsil_id == Tehsil.tehsil_id)
        .join(District, Tehsil.district_id == District.district_id)
        .order_by(District.district_name, City.city_name)
    ).all()
    return [
        CityOut(
            city_id=c.city_id,
            city_name=c.city_name,
            district_name=d.district_name,
        )
        for c, t, d in rows
    ]
