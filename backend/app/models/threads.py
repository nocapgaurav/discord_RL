"""Thread extension models for channels of type ``*_thread``."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ThreadMetadata(Base):
    """1:1 extension when ``channels.parent_channel_id`` is set on a thread row."""

    __tablename__ = "thread_metadata"

    channel_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), primary_key=True
    )
    owner_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=False
    )
    # When the thread was started from a message, links back to it so the parent
    # channel can render the inline "thread" card under that message.
    starter_message_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("messages.message_id", ondelete="SET NULL"), index=True
    )
    archived: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    archive_timestamp: Mapped[Optional[datetime]] = mapped_column(DateTime)
    auto_archive_duration: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("4320")
    )
    locked: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    invitable: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    message_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    total_messages_sent: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    member_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))

    __table_args__ = (
        CheckConstraint(
            "auto_archive_duration IN (60, 1440, 4320, 10080)",
            name="thread_metadata_auto_archive_check",
        ),
    )


class ThreadMember(Base):
    __tablename__ = "thread_members"

    channel_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True, index=True
    )
    joined_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )
