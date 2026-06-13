import enum
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean, DateTime, Enum, ForeignKey, Index,
    Integer, String, UniqueConstraint, text,
)
from sqlalchemy import FetchedValue
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base

if TYPE_CHECKING:
    from app.db.models.geography import City
    from app.db.models.utility import UtilityAccount
    from app.db.models.alert import Alert


class BankingType(str, enum.Enum):
    CONVENTIONAL = "CONVENTIONAL"
    ISLAMIC = "ISLAMIC"


class Region(Base):
    __tablename__ = "region"

    region_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    region_desc: Mapped[str] = mapped_column(String(120))

    __table_args__ = (UniqueConstraint("region_desc", name="uq_region"),)

    areas: Mapped[list["Area"]] = relationship(back_populates="region")


class Area(Base):
    __tablename__ = "area"

    area_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    region_id: Mapped[int] = mapped_column(ForeignKey("region.region_id"))
    area_name: Mapped[str] = mapped_column(String(120))

    __table_args__ = (UniqueConstraint("region_id", "area_name", name="uq_area"),)

    region: Mapped[Region] = relationship(back_populates="areas")
    branches: Mapped[list["Branch"]] = relationship(back_populates="area")


class Branch(Base):
    __tablename__ = "branch"

    branch_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    branch_code: Mapped[str] = mapped_column(String(20))
    branch_name: Mapped[str] = mapped_column(String(160))
    area_id: Mapped[int] = mapped_column(ForeignKey("area.area_id"))
    city_id: Mapped[int] = mapped_column(ForeignKey("city.city_id"))
    address: Mapped[str | None] = mapped_column(String(255))
    bank_group: Mapped[str | None] = mapped_column(String(60))
    banking_type: Mapped[BankingType] = mapped_column(
        Enum(BankingType),
        default=BankingType.CONVENTIONAL,
        server_default=BankingType.CONVENTIONAL.value,
    )
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("1"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=text("CURRENT_TIMESTAMP")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        server_default=text("CURRENT_TIMESTAMP"),
        server_onupdate=FetchedValue(),
    )

    __table_args__ = (
        UniqueConstraint("branch_code", name="uq_branch_code"),
        Index("ix_branch_area", "area_id"),
        Index("ix_branch_city", "city_id"),
    )

    area: Mapped[Area] = relationship(back_populates="branches")
    # cross-file relationships: City, UtilityAccount, Alert are in other modules.
    # Use registry string form (no Mapped[]) so SQLAlchemy resolves via registry,
    # not via typing.get_type_hints() against this module's globals.
    city = relationship("City", back_populates="branches")
    utility_accounts = relationship("UtilityAccount", back_populates="branch")
    alerts = relationship("Alert", back_populates="branch")
