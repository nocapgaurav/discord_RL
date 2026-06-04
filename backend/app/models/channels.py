"""Channels and channel-related ORM models.

Covers:
- ``channels``                       — every channel kind (text/voice/dm/group_dm/
                                       public_thread/private_thread/announcement_thread/
                                       forum/media/stage/category/announcement)
- ``voice_channels``                 — 1:1 extension for voice/stage
- ``channel_members``                — DM / group-DM participant list
- ``channel_permission_overwrites``  — per-channel role/user ACL overrides
"""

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
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

_CHANNEL_TYPES = (
    "text",
    "voice",
    "announcement",
    "dm",
    "group_dm",
    "public_thread",
    "private_thread",
    "announcement_thread",
    "forum",
    "media",
    "stage",
    "category",
)


class Channel(Base):
    __tablename__ = "channels"

    channel_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    server_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), index=True
    )
    category_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("server_categories.category_id", ondelete="SET NULL"), index=True
    )
    parent_channel_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), index=True
    )
    name: Mapped[Optional[str]] = mapped_column(String(100))
    type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    # Group-DM owner (Discord's `owner_id`): the recipient who can rename/icon
    # the group, remove members, and transfer ownership. NULL for 1:1 DMs and
    # guild channels; set to the creator on group-DM creation.
    owner_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="SET NULL"), index=True
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    topic: Mapped[Optional[str]] = mapped_column(Text)
    is_nsfw: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    # Per-conversation spam classification (used by DM tray routing).
    # Symmetric: both participants see the channel the same way. Defaults to 0
    # so existing rows stay classified as not-spam.
    is_likely_spam: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    rate_limit_per_user: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    default_auto_archive_minutes: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("4320")
    )
    # Forum-channel-only: the emoji that appears on every post card by default
    # (Discord's "default reaction"). Exactly one of the two columns is non-null
    # at runtime: unicode literal OR a custom-emoji row.
    default_reaction_emoji: Mapped[Optional[str]] = mapped_column(String(64))
    default_reaction_emoji_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("custom_emojis.emoji_id", ondelete="SET NULL")
    )
    # Forum-channel-only display defaults (mirror Discord's forum Channel object).
    # default_forum_layout: 0=not set, 1=list, 2=gallery.
    default_forum_layout: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    # default_sort_order: NULL=not set, 0=latest activity, 1=creation date.
    default_sort_order: Mapped[Optional[int]] = mapped_column(Integer)
    # default_tag_setting: 0=match some (OR), 1=match all (AND).
    default_tag_setting: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    # Slowmode applied to messages *inside* each forum post thread, distinct from
    # rate_limit_per_user (which limits new-post creation).
    default_thread_rate_limit_per_user: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    last_message_id: Mapped[Optional[int]] = mapped_column(Integer)
    last_pin_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    flags: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )
    archived_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime)

    __table_args__ = (
        Index("idx_channels_server_pos", "server_id", "position"),
        # Quick Switcher channel search filters `server_id IN (...)` + `type IN
        # (...)` and orders by `last_message_id DESC`; this composite serves both
        # the filter and the sort so the hot search path avoids a filesort.
        Index("ix_channels_server_type_last_msg", "server_id", "type", "last_message_id"),
        CheckConstraint(
            "type IN (" + ",".join(repr(t) for t in _CHANNEL_TYPES) + ")",
            name="channels_type_check",
        ),
    )


class VoiceChannel(Base):
    """1:1 extension when ``channels.type`` is voice/stage."""

    __tablename__ = "voice_channels"

    channel_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), primary_key=True
    )
    bitrate: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("64000"))
    user_limit: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    rtc_region: Mapped[Optional[str]] = mapped_column(String(32))
    video_quality_mode: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default=text("'auto'")
    )
    voice_status: Mapped[Optional[str]] = mapped_column(String(500))

    __table_args__ = (
        CheckConstraint(
            "video_quality_mode IN ('auto','full')", name="voice_channels_quality_check"
        ),
    )


class ChannelMember(Base):
    """DM / group-DM participant.

    ``closed_at`` lets the user "close" a DM from the sidebar without
    deleting message history: when non-null, the conversation is hidden
    from `GET /users/@me/channels` for that member. Re-opens by setting
    it back to NULL (e.g. when the other party sends a new message).
    """

    __tablename__ = "channel_members"

    channel_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True, index=True
    )
    joined_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )
    closed_at: Mapped[Optional[datetime]] = mapped_column(
        DateTime, nullable=True
    )


class ChannelPermissionOverwrite(Base):
    """Per-channel allow/deny override for either a role or a user."""

    __tablename__ = "channel_permission_overwrites"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    channel_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), nullable=False, index=True
    )
    role_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("roles.role_id", ondelete="CASCADE")
    )
    user_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE")
    )
    allow_bits: Mapped[str] = mapped_column(String(32), nullable=False, server_default=text("'0'"))
    deny_bits: Mapped[str] = mapped_column(String(32), nullable=False, server_default=text("'0'"))

    __table_args__ = (
        UniqueConstraint("channel_id", "role_id", name="uniq_overwrite_role"),
        UniqueConstraint("channel_id", "user_id", name="uniq_overwrite_user"),
        CheckConstraint(
            "(role_id IS NULL) <> (user_id IS NULL)", name="overwrite_exactly_one_target"
        ),
    )


class CategoryPermissionOverwrite(Base):
    """Per-category allow/deny override for a role or a user. Channels under a
    category copy these on creation and via "Sync Now" (copy-based sync), so a
    synced channel's own overwrites mirror its category's."""

    __tablename__ = "category_permission_overwrites"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    category_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("server_categories.category_id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("roles.role_id", ondelete="CASCADE")
    )
    user_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE")
    )
    allow_bits: Mapped[str] = mapped_column(String(32), nullable=False, server_default=text("'0'"))
    deny_bits: Mapped[str] = mapped_column(String(32), nullable=False, server_default=text("'0'"))

    __table_args__ = (
        UniqueConstraint("category_id", "role_id", name="uniq_cat_overwrite_role"),
        UniqueConstraint("category_id", "user_id", name="uniq_cat_overwrite_user"),
        CheckConstraint(
            "(role_id IS NULL) <> (user_id IS NULL)", name="cat_overwrite_exactly_one_target"
        ),
    )
