"""Per-(user, channel) read state for unread + mention badges."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, Index, Integer, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ChannelRead(Base):
    __tablename__ = "channel_reads"

    # Quick Switcher's default view orders the current user's read rows by
    # recency (`_recent_read_channel_ids`) and filters unread mentions
    # (`_mention_channel_ids`). This composite turns the per-user
    # `ORDER BY updated_at DESC` from a filesort into an index range scan.
    __table_args__ = (
        Index("ix_channel_reads_user_updated", "user_id", "updated_at"),
        # The composite PK leads on user_id, so a join/probe on channel_id alone
        # (e.g. the unread_map outerjoin against channels) has no usable index.
        # This single-column index covers that probe as channel_reads grows.
        Index("ix_channel_reads_channel", "channel_id"),
    )

    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    channel_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), primary_key=True
    )
    last_read_message_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("messages.message_id", ondelete="SET NULL")
    )
    mention_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        server_default=text("CURRENT_TIMESTAMP"),
    )


class MentionDismissal(Base):
    """Per-(user, message) inbox dismissal — mirrors Discord's "acknowledge mention".

    The Inbox › Mentions tab is computed live from ``message_mentions`` joined to
    ``messages``; clicking the per-message "✕" permanently removes that one mention
    from the user's inbox. ``channel_reads`` is a per-channel watermark and cannot
    express "this specific message dismissed while others in the channel remain",
    so dismissals live in their own table. Sparse: one row per explicitly cleared
    mention.
    """

    __tablename__ = "mention_dismissals"

    # The composite PK (user_id, message_id) is itself the lookup index — no
    # separate Index needed.

    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    message_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("messages.message_id", ondelete="CASCADE"), primary_key=True
    )
    dismissed_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )
