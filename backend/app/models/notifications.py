"""Notification inbox ORM model."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Notification(Base):
    __tablename__ = "notifications"

    notification_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True
    )
    type: Mapped[str] = mapped_column(String(32), nullable=False)
    related_type: Mapped[Optional[str]] = mapped_column(String(32))
    related_id: Mapped[Optional[int]] = mapped_column(Integer)
    preview_text: Mapped[Optional[str]] = mapped_column(Text)
    is_read: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        Index("idx_notif_user_unread", "user_id", "is_read", "created_at"),
        CheckConstraint(
            "type IN ('mention','reply','reaction','friend_request','server_invite',"
            "'event_reminder','boost','gift_received','nitro_renewal','system')",
            name="notifications_type_check",
        ),
    )
