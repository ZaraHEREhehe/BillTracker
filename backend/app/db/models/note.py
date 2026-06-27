from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, String, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


class AdminNote(Base):
    __tablename__ = "admin_note"

    note_id:    Mapped[int]      = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    admin_id:   Mapped[int]      = mapped_column(ForeignKey("admin_user.user_id"))
    note_text:  Mapped[str]      = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (Index("ix_note_admin", "admin_id"),)

    admin = relationship("AdminUser")
