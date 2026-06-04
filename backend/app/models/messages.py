"""Message ORM models (root row + attachments + mentions + references + pins)."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

_MESSAGE_TYPES = (
    "default",
    "reply",
    "thread_starter",
    "forward",
    "call",
    "system",
    "user_join",
    "channel_pinned",
    "poll_result",
    "group_name_change",
)


class Message(Base):
    __tablename__ = "messages"

    message_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    channel_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=False, index=True
    )
    content: Mapped[Optional[str]] = mapped_column(Text)
    message_type: Mapped[str] = mapped_column(
        String(32), nullable=False, server_default=text("'default'")
    )
    reply_to_message_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("messages.message_id", ondelete="SET NULL")
    )
    webhook_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("webhooks.webhook_id", ondelete="SET NULL")
    )
    application_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("applications.application_id", ondelete="SET NULL")
    )
    flags: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    is_pinned: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    pinned_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    tts: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    mentions_everyone: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )
    edited_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime)

    __table_args__ = (
        Index("idx_msg_channel_recent", "channel_id", "created_at"),
        # Covers the channel feed query: WHERE channel_id=? AND deleted_at IS NULL
        # ORDER BY message_id DESC — index-only seek + sort, no post-filter scan.
        Index("idx_msg_channel_active", "channel_id", "deleted_at", "message_id"),
        # Covers the Mod View Server-Activity drill-down + activity counts:
        # WHERE user_id=? AND channel_id IN(...) AND deleted_at IS NULL
        # ORDER BY message_id DESC — per-(user, channel) seek + ordered read,
        # avoiding a full user-message scan + sort on a 5 GB messages table.
        Index(
            "idx_msg_user_channel_active",
            "user_id",
            "channel_id",
            "deleted_at",
            "message_id",
        ),
        # Sparse index for the Inbox › Mentions `@everyone` broadcast lookup
        # (`WHERE mentions_everyone = 1`) — indexes only the handful of broadcast
        # rows so the scan stays O(broadcasts), not O(all messages), at 5 GB.
        Index(
            "idx_msg_mentions_everyone",
            "message_id",
            sqlite_where=text("mentions_everyone = 1"),
        ),
        CheckConstraint(
            "message_type IN (" + ",".join(repr(t) for t in _MESSAGE_TYPES) + ")",
            name="messages_type_check",
        ),
    )


class MessageAttachment(Base):
    __tablename__ = "message_attachments"

    attachment_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    message_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("messages.message_id", ondelete="CASCADE"), nullable=False, index=True
    )
    file_url: Mapped[str] = mapped_column(Text, nullable=False)
    file_name: Mapped[Optional[str]] = mapped_column(String(255))
    file_size: Mapped[Optional[int]] = mapped_column(Integer)
    mime_type: Mapped[Optional[str]] = mapped_column(String(128))
    width: Mapped[Optional[int]] = mapped_column(Integer)
    height: Mapped[Optional[int]] = mapped_column(Integer)
    duration_secs: Mapped[Optional[float]] = mapped_column(Float)
    waveform: Mapped[Optional[str]] = mapped_column(Text)
    is_spoiler: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    # Sensitive-content classifier flags consumed by the user's per-category /
    # per-context Show / Blur / Block preference in Content & Social settings.
    is_mature:  Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    is_graphic: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    description: Mapped[Optional[str]] = mapped_column(Text)  # alt text


class MessageMention(Base):
    """Parsed user/role/channel mentions from a message (for unread badges + search)."""

    __tablename__ = "message_mentions"

    message_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("messages.message_id", ondelete="CASCADE"), primary_key=True
    )
    kind: Mapped[str] = mapped_column(String(16), primary_key=True)
    ref_id: Mapped[Optional[int]] = mapped_column(Integer, primary_key=True)

    __table_args__ = (
        Index("idx_mentions_ref", "kind", "ref_id"),
        CheckConstraint(
            "kind IN ('user','role','channel','everyone','here')", name="mentions_kind_check"
        ),
    )


class MessageReference(Base):
    """Either a reply pointer (no snapshot) or a forward (with frozen snapshot)."""

    __tablename__ = "message_references"

    message_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("messages.message_id", ondelete="CASCADE"), primary_key=True
    )
    ref_type: Mapped[str] = mapped_column(String(16), nullable=False)
    ref_channel_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="SET NULL")
    )
    ref_server_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="SET NULL")
    )
    ref_message_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("messages.message_id", ondelete="SET NULL")
    )
    snapshot_author_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="SET NULL")
    )
    snapshot_content: Mapped[Optional[str]] = mapped_column(Text)
    snapshot_created_at: Mapped[Optional[datetime]] = mapped_column(DateTime)

    __table_args__ = (
        CheckConstraint("ref_type IN ('reply','forward')", name="message_references_type_check"),
    )


class PinnedMessage(Base):
    """Tracks who pinned each pinned message, ordered by pinned_at."""

    __tablename__ = "pinned_messages"

    channel_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), primary_key=True
    )
    message_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("messages.message_id", ondelete="CASCADE"), primary_key=True
    )
    pinned_by: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="SET NULL")
    )
    pinned_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )
