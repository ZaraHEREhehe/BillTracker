import enum
from datetime import datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    BigInteger, Boolean, DateTime, Enum, ForeignKey, Index,
    Integer, Numeric, String, text,
)
from sqlalchemy import FetchedValue
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base

if TYPE_CHECKING:
    from app.db.models.utility import UtilityAccount, UtilityProvider
    from app.db.models.bill import Bill


class ScrapeJobStatus(str, enum.Enum):
    PENDING = "PENDING"
    RUNNING = "RUNNING"
    SUCCESS = "SUCCESS"
    FAILED = "FAILED"
    RETRYING = "RETRYING"
    SKIPPED = "SKIPPED"


class ScrapeAttemptStatus(str, enum.Enum):
    SUCCESS = "SUCCESS"
    FAILED = "FAILED"
    TIMEOUT = "TIMEOUT"


class ScrapeJob(Base):
    __tablename__ = "scrape_job"

    job_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    account_id: Mapped[int] = mapped_column(ForeignKey("utility_account.account_id"))
    provider_id: Mapped[int] = mapped_column(ForeignKey("utility_provider.provider_id"))
    scheduled_for: Mapped[datetime] = mapped_column(DateTime)
    status: Mapped[ScrapeJobStatus] = mapped_column(
        Enum(ScrapeJobStatus),
        default=ScrapeJobStatus.PENDING,
        server_default=ScrapeJobStatus.PENDING.value,
    )
    attempt_count: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    # Retry budget (hard stop). Kept in sync with settings.SCRAPE_MAX_ATTEMPTS — every
    # job-creating path passes it explicitly; this default is the safety net so a row
    # can never silently get a different budget than the scheduler uses.
    max_attempts: Mapped[int] = mapped_column(Integer, server_default=text("25"))
    worker_id: Mapped[str | None] = mapped_column(String(64))
    last_error: Mapped[str | None] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=text("CURRENT_TIMESTAMP")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        server_default=text("CURRENT_TIMESTAMP"),
        server_onupdate=FetchedValue(),
    )

    __table_args__ = (
        Index("ix_job_status_sched", "status", "scheduled_for"),
        Index("ix_job_account", "account_id"),
    )

    # cross-file: UtilityAccount and UtilityProvider are in utility.py
    account = relationship("UtilityAccount", back_populates="scrape_jobs")
    provider = relationship("UtilityProvider", back_populates="scrape_jobs")
    attempts: Mapped[list["ScrapeAttempt"]] = relationship(back_populates="job")


class ScrapeAttempt(Base):
    __tablename__ = "scrape_attempt"

    attempt_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("scrape_job.job_id"))
    attempt_no: Mapped[int] = mapped_column(Integer)
    started_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=text("CURRENT_TIMESTAMP")
    )
    finished_at: Mapped[datetime | None] = mapped_column(DateTime)
    status: Mapped[ScrapeAttemptStatus] = mapped_column(Enum(ScrapeAttemptStatus))
    ocr_used: Mapped[bool] = mapped_column(Boolean, server_default=text("0"))
    ocr_confidence: Mapped[Decimal | None] = mapped_column(Numeric(5, 2))
    pages_processed: Mapped[int | None] = mapped_column(Integer)
    error_message: Mapped[str | None] = mapped_column(String(500))

    __table_args__ = (Index("ix_attempt_job", "job_id"),)

    job: Mapped[ScrapeJob] = relationship(back_populates="attempts")
    # cross-file: Bill is in bill.py
    bills = relationship("Bill", back_populates="source_attempt")
