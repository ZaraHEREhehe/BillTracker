import enum
from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    BigInteger, Boolean, CHAR, Date, DateTime, Enum, ForeignKey,
    Index, Numeric, SmallInteger, String, UniqueConstraint, text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base

if TYPE_CHECKING:
    from app.db.models.utility import UtilityAccount
    from app.db.models.scraping import ScrapeAttempt
    from app.db.models.system import AdminUser


class BillStatus(str, enum.Enum):
    UNPAID = "UNPAID"
    OVERDUE = "OVERDUE"
    PAID = "PAID"


class Bill(Base):
    __tablename__ = "bill"

    bill_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    account_id: Mapped[int] = mapped_column(ForeignKey("utility_account.account_id"))
    billing_month: Mapped[int] = mapped_column(SmallInteger)
    billing_year: Mapped[int] = mapped_column(SmallInteger)
    issue_date: Mapped[date | None] = mapped_column(Date)
    due_date: Mapped[date] = mapped_column(Date)
    amount_payable: Mapped[Decimal] = mapped_column(Numeric(14, 2))
    amount_after_due: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    units_consumed: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    bill_fingerprint: Mapped[str] = mapped_column(CHAR(64))
    source_attempt_id: Mapped[int | None] = mapped_column(
        ForeignKey("scrape_attempt.attempt_id")
    )
    ocr_confidence: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))
    consumer_name: Mapped[str | None] = mapped_column(String(255))
    gst_amount: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    income_tax_amount: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    # Single combined tax total. The newer PITC bill format reports one "TAXES"
    # line instead of separate GST + Income Tax; gst_amount / income_tax_amount
    # are kept for older bills and detailed breakdowns.
    tax_amount: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    arrears: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    current_expense: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    retrieved_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=text("CURRENT_TIMESTAMP")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        UniqueConstraint("bill_fingerprint", name="uq_bill_fingerprint"),
        Index("ix_bill_account_period", "account_id", "billing_year", "billing_month"),
        Index("ix_bill_due", "due_date"),
    )

    # cross-file: UtilityAccount and ScrapeAttempt are in other modules
    account = relationship("UtilityAccount", back_populates="bills")
    source_attempt = relationship("ScrapeAttempt", back_populates="bills")
    status_history: Mapped[list["BillStatusHistory"]] = relationship(back_populates="bill")


class BillStatusHistory(Base):
    __tablename__ = "bill_status_history"

    status_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    bill_id: Mapped[int] = mapped_column(ForeignKey("bill.bill_id"))
    status: Mapped[BillStatus] = mapped_column(Enum(BillStatus))
    is_manual: Mapped[bool] = mapped_column(Boolean, server_default=text("0"))
    changed_by: Mapped[int | None] = mapped_column(ForeignKey("admin_user.user_id"))
    note: Mapped[str | None] = mapped_column(String(255))
    changed_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (Index("ix_status_bill", "bill_id"),)

    bill: Mapped[Bill] = relationship(back_populates="status_history")
    # cross-file: AdminUser is in system.py
    admin_user = relationship("AdminUser")
