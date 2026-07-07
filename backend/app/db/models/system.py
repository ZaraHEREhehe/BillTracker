import enum
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    BigInteger, Boolean, DateTime, Enum, ForeignKey, Index,
    Integer, JSON, Numeric, String, UniqueConstraint, text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


class UserRole(str, enum.Enum):
    SUPER_ADMIN   = "SUPER_ADMIN"
    ADMIN         = "ADMIN"
    REGIONAL_USER = "REGIONAL_USER"


class AccessRequestStatus(str, enum.Enum):
    PENDING  = "PENDING"
    APPROVED = "APPROVED"
    REJECTED = "REJECTED"


class ReportFormat(str, enum.Enum):
    CSV = "CSV"
    XLSX = "XLSX"


class ReportStatus(str, enum.Enum):
    PENDING = "PENDING"
    RUNNING = "RUNNING"
    SUCCESS = "SUCCESS"
    FAILED = "FAILED"


class AdminUser(Base):
    __tablename__ = "admin_user"

    user_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(64))
    password_hash: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[str | None] = mapped_column(String(128))
    role: Mapped[UserRole] = mapped_column(
        Enum(UserRole),
        default=UserRole.SUPER_ADMIN,
        server_default=UserRole.SUPER_ADMIN.value,
    )
    # NULL for SUPER_ADMIN and ADMIN; required for REGIONAL_USER
    region_id: Mapped[int | None] = mapped_column(ForeignKey("region.region_id"), nullable=True)
    must_change_password: Mapped[bool] = mapped_column(Boolean, server_default=text("0"))
    is_active: Mapped[bool] = mapped_column(Boolean, server_default=text("1"))
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime)
    gmail: Mapped[str | None] = mapped_column(String(180), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        UniqueConstraint("username", name="uq_admin_username"),
        Index("ix_admin_user_region", "region_id"),
    )

    region = relationship("Region", foreign_keys=[region_id])


class AccessRequest(Base):
    """Pending sign-up request submitted from the Login page."""
    __tablename__ = "access_request"

    request_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    full_name: Mapped[str] = mapped_column(String(128))
    email: Mapped[str] = mapped_column(String(180))
    requested_role: Mapped[UserRole] = mapped_column(Enum(UserRole))
    # For REGIONAL_USER requests, the applicant selects their region
    requested_region_id: Mapped[int | None] = mapped_column(
        ForeignKey("region.region_id"), nullable=True
    )
    status: Mapped[AccessRequestStatus] = mapped_column(
        Enum(AccessRequestStatus),
        default=AccessRequestStatus.PENDING,
        server_default=AccessRequestStatus.PENDING.value,
    )
    # Filled when approved: the created user account
    approved_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("admin_user.user_id"), nullable=True
    )
    reviewed_by: Mapped[int | None] = mapped_column(
        ForeignKey("admin_user.user_id"), nullable=True
    )
    requested_username: Mapped[str | None] = mapped_column(String(64), nullable=True)
    requested_password_hash: Mapped[str | None] = mapped_column(String(256), nullable=True)
    notes: Mapped[str | None] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=text("CURRENT_TIMESTAMP")
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime)

    __table_args__ = (
        Index("ix_access_request_status", "status"),
        Index("ix_access_request_created", "created_at"),
    )

    requested_region = relationship("Region", foreign_keys=[requested_region_id])
    approved_user    = relationship("AdminUser", foreign_keys=[approved_user_id])
    reviewer         = relationship("AdminUser", foreign_keys=[reviewed_by])


class ReportRun(Base):
    __tablename__ = "report_run"

    report_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    report_type: Mapped[str] = mapped_column(String(60))
    params_json: Mapped[dict | None] = mapped_column(JSON)
    output_format: Mapped[ReportFormat] = mapped_column(Enum(ReportFormat))
    status: Mapped[ReportStatus] = mapped_column(
        Enum(ReportStatus),
        default=ReportStatus.PENDING,
        server_default=ReportStatus.PENDING.value,
    )
    generated_by: Mapped[int] = mapped_column(ForeignKey("admin_user.user_id"))
    started_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=text("CURRENT_TIMESTAMP")
    )
    finished_at: Mapped[datetime | None] = mapped_column(DateTime)

    __table_args__ = (Index("ix_report_type", "report_type"),)

    admin_user: Mapped[AdminUser] = relationship()


class SystemMetric(Base):
    __tablename__ = "system_metric"

    metric_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    metric_key: Mapped[str] = mapped_column(String(60))
    metric_value: Mapped[Decimal] = mapped_column(Numeric(14, 4))
    captured_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (Index("ix_metric_key_time", "metric_key", "captured_at"),)
