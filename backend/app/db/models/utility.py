import enum
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    BigInteger, Boolean, DateTime, Enum, ForeignKey, Index,
    Integer, JSON, String, UniqueConstraint, text,
)
from sqlalchemy import FetchedValue
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base

if TYPE_CHECKING:
    from app.db.models.branch import Branch
    from app.db.models.system import AdminUser
    from app.db.models.bill import Bill
    from app.db.models.scraping import ScrapeJob
    from app.db.models.alert import Alert


class BillingCycle(str, enum.Enum):
    MONTHLY = "MONTHLY"
    BIMONTHLY = "BIMONTHLY"
    QUARTERLY = "QUARTERLY"


class UtilityType(Base):
    __tablename__ = "utility_type"

    utility_type_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    type_name: Mapped[str] = mapped_column(String(40))

    __table_args__ = (UniqueConstraint("type_name", name="uq_utility_type"),)

    providers: Mapped[list["UtilityProvider"]] = relationship(back_populates="utility_type")


class UtilityProvider(Base):
    __tablename__ = "utility_provider"

    provider_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ntn: Mapped[str] = mapped_column(String(20))
    provider_name: Mapped[str] = mapped_column(String(160))
    utility_type_id: Mapped[int] = mapped_column(ForeignKey("utility_type.utility_type_id"))
    portal_url: Mapped[str | None] = mapped_column(String(255))
    scraper_config: Mapped[dict | None] = mapped_column(JSON)
    gst_no: Mapped[str | None] = mapped_column(String(30))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("1"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (UniqueConstraint("ntn", name="uq_provider_ntn"),)

    utility_type: Mapped[UtilityType] = relationship(back_populates="providers")
    accounts: Mapped[list["UtilityAccount"]] = relationship(back_populates="provider")
    scrape_jobs = relationship("ScrapeJob", back_populates="provider")


class UtilityAccount(Base):
    __tablename__ = "utility_account"

    account_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branch.branch_id"))
    provider_id: Mapped[int] = mapped_column(ForeignKey("utility_provider.provider_id"))
    consumer_no: Mapped[str] = mapped_column(String(60))
    reference_no: Mapped[str | None] = mapped_column(String(60))
    account_label: Mapped[str | None] = mapped_column(String(120))
    billing_cycle: Mapped[BillingCycle] = mapped_column(
        Enum(BillingCycle),
        default=BillingCycle.MONTHLY,
        server_default=BillingCycle.MONTHLY.value,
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
        UniqueConstraint("provider_id", "consumer_no", name="uq_provider_consumer"),
        Index("ix_acct_branch", "branch_id"),
        Index("ix_acct_provider", "provider_id"),
    )

    provider: Mapped[UtilityProvider] = relationship(back_populates="accounts")
    changes: Mapped[list["UtilityAccountChange"]] = relationship(back_populates="account")
    # cross-file: Branch, Bill, ScrapeJob, Alert are in other modules
    branch = relationship("Branch", back_populates="utility_accounts")
    bills = relationship("Bill", back_populates="account")
    scrape_jobs = relationship("ScrapeJob", back_populates="account")
    alerts = relationship("Alert", back_populates="account")


class UtilityAccountChange(Base):
    __tablename__ = "utility_account_change"

    change_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    account_id: Mapped[int] = mapped_column(ForeignKey("utility_account.account_id"))
    field_name: Mapped[str] = mapped_column(String(40))
    old_value: Mapped[str | None] = mapped_column(String(255))
    new_value: Mapped[str | None] = mapped_column(String(255))
    changed_by: Mapped[int] = mapped_column(ForeignKey("admin_user.user_id"))
    changed_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (Index("ix_acct_change_acct", "account_id"),)

    account: Mapped[UtilityAccount] = relationship(back_populates="changes")
    admin_user = relationship("AdminUser")
