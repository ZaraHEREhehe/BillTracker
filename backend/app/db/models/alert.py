import enum
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    BigInteger, DateTime, Enum, ForeignKey, Index,
    String, text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base

if TYPE_CHECKING:
    from app.db.models.branch import Branch
    from app.db.models.utility import UtilityAccount
    from app.db.models.system import AdminUser


class AlertType(str, enum.Enum):
    OVERDUE_BILL    = "OVERDUE_BILL"
    MISSING_BILL    = "MISSING_BILL"
    SCRAPE_FAILURE  = "SCRAPE_FAILURE"
    ABNORMAL_SPIKE  = "ABNORMAL_SPIKE"
    UNUSUAL_ARREARS = "UNUSUAL_ARREARS"
    SYSTEM_ERROR    = "SYSTEM_ERROR"


class AlertSeverity(str, enum.Enum):
    INFO = "INFO"
    WARNING = "WARNING"
    CRITICAL = "CRITICAL"


class AlertStatus(str, enum.Enum):
    OPEN = "OPEN"
    ACKNOWLEDGED = "ACKNOWLEDGED"
    RESOLVED = "RESOLVED"


class Alert(Base):
    __tablename__ = "alert"

    alert_id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    alert_type: Mapped[AlertType] = mapped_column(Enum(AlertType))
    severity: Mapped[AlertSeverity] = mapped_column(
        Enum(AlertSeverity),
        default=AlertSeverity.WARNING,
        server_default=AlertSeverity.WARNING.value,
    )
    branch_id: Mapped[int | None] = mapped_column(ForeignKey("branch.branch_id"))
    account_id: Mapped[int | None] = mapped_column(ForeignKey("utility_account.account_id"))
    entity_type: Mapped[str | None] = mapped_column(String(40))
    entity_id: Mapped[str | None] = mapped_column(String(40))
    message: Mapped[str] = mapped_column(String(500))
    status: Mapped[AlertStatus] = mapped_column(
        Enum(AlertStatus),
        default=AlertStatus.OPEN,
        server_default=AlertStatus.OPEN.value,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=text("CURRENT_TIMESTAMP")
    )
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime)
    resolved_by: Mapped[int | None] = mapped_column(ForeignKey("admin_user.user_id"))

    __table_args__ = (
        Index("ix_alert_status_type", "status", "alert_type"),
        Index("ix_alert_branch", "branch_id"),
    )

    # cross-file: Branch, UtilityAccount, AdminUser are all in other modules
    branch = relationship("Branch", back_populates="alerts")
    account = relationship("UtilityAccount", back_populates="alerts")
    resolver = relationship("AdminUser")
