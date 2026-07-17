from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base

if TYPE_CHECKING:
    from app.db.models.branch import Branch


class Province(Base):
    __tablename__ = "province"

    province_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    province_name: Mapped[str] = mapped_column(String(80))

    __table_args__ = (UniqueConstraint("province_name", name="uq_province"),)

    divisions: Mapped[list["Division"]] = relationship(back_populates="province")


class Division(Base):
    __tablename__ = "division"

    division_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    province_id: Mapped[int] = mapped_column(ForeignKey("province.province_id"))
    division_name: Mapped[str] = mapped_column(String(80))

    __table_args__ = (UniqueConstraint("province_id", "division_name", name="uq_division"),)

    province: Mapped[Province] = relationship(back_populates="divisions")
    districts: Mapped[list["District"]] = relationship(back_populates="division")


class District(Base):
    __tablename__ = "district"

    district_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    division_id: Mapped[int] = mapped_column(ForeignKey("division.division_id"))
    district_name: Mapped[str] = mapped_column(String(80))

    __table_args__ = (UniqueConstraint("division_id", "district_name", name="uq_district"),)

    division: Mapped[Division] = relationship(back_populates="districts")
    tehsils: Mapped[list["Tehsil"]] = relationship(back_populates="district")


class Tehsil(Base):
    __tablename__ = "tehsil"

    tehsil_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    district_id: Mapped[int] = mapped_column(ForeignKey("district.district_id"))
    tehsil_name: Mapped[str] = mapped_column(String(80))

    __table_args__ = (UniqueConstraint("district_id", "tehsil_name", name="uq_tehsil"),)

    district: Mapped[District] = relationship(back_populates="tehsils")
    cities: Mapped[list["City"]] = relationship(back_populates="tehsil")


class City(Base):
    __tablename__ = "city"

    city_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    tehsil_id: Mapped[int] = mapped_column(ForeignKey("tehsil.tehsil_id"))
    city_name: Mapped[str] = mapped_column(String(80))

    __table_args__ = (UniqueConstraint("tehsil_id", "city_name", name="uq_city"),)

    tehsil: Mapped[Tehsil] = relationship(back_populates="cities")
    # NOTE: branches no longer link to a city — the branch network is located by
    # Area + Region only (see migration 012). The city/geography tables remain for
    # the province→city lookup endpoints.
