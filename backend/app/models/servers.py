"""Server (guild), membership, and signal ORM models."""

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


class Server(Base):
    """Discord 'guild'.

    The four ``*_channel_id`` columns are nullable on purpose — their FKs to
    ``channels`` are added in a *second pass* of the initial migration to break
    the servers ↔ channels cycle.
    """

    __tablename__ = "servers"

    server_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    owner_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=False, index=True
    )
    icon_url: Mapped[Optional[str]] = mapped_column(Text)
    icon_animated: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    banner_url: Mapped[Optional[str]] = mapped_column(Text)
    banner_animated: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    splash_url: Mapped[Optional[str]] = mapped_column(Text)
    discovery_splash_url: Mapped[Optional[str]] = mapped_column(Text)
    description: Mapped[Optional[str]] = mapped_column(Text)
    verification_level: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default=text("'none'")
    )
    default_message_notifications: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default=text("'mentions'")
    )
    explicit_content_filter: Mapped[str] = mapped_column(
        String(32), nullable=False, server_default=text("'disabled'")
    )
    show_member_list_as_channel: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    is_community: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    is_discoverable: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    # Server-Profile preview prefs (live preview banner gradient + private-profile gate).
    banner_swatch_index: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    private_profile: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    preferred_locale: Mapped[str] = mapped_column(String(16), nullable=False, server_default=text("'en-US'"))
    boost_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    boost_level: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    features: Mapped[Optional[str]] = mapped_column(Text)  # JSON array
    afk_channel_id: Mapped[Optional[int]] = mapped_column(Integer)
    afk_timeout_seconds: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("300"))
    system_channel_id: Mapped[Optional[int]] = mapped_column(Integer)
    # Discord system-channel flags bitfield (suppress-* bits) — see
    # Discord API docs: resources/guild#guild-object-system-channel-flags
    system_channel_flags: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    rules_channel_id: Mapped[Optional[int]] = mapped_column(Integer)
    public_updates_channel_id: Mapped[Optional[int]] = mapped_column(Integer)
    # Server-wide "Pause Invites" moderation toggle. When set, all invites for
    # the guild are suspended (creation rejected, resolution blocked) until an
    # admin resumes them. Mirrors Discord's INVITES_DISABLED guild feature.
    invites_paused: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        server_default=text("CURRENT_TIMESTAMP"),
    )

    __table_args__ = (
        CheckConstraint(
            "verification_level IN ('none','low','medium','high','very_high')",
            name="servers_verification_check",
        ),
        CheckConstraint(
            "default_message_notifications IN ('all','mentions')",
            name="servers_dmn_check",
        ),
        CheckConstraint(
            "explicit_content_filter IN ('disabled','members_without_roles','all_members')",
            name="servers_ecf_check",
        ),
        CheckConstraint("boost_level BETWEEN 0 AND 3", name="servers_boost_level_check"),
        CheckConstraint(
            "banner_swatch_index >= 0 AND banner_swatch_index <= 9",
            name="ck_servers_banner_swatch_range",
        ),
        CheckConstraint(
            "private_profile IN (0, 1)",
            name="ck_servers_private_profile_bool",
        ),
        CheckConstraint(
            "system_channel_flags >= 0 AND system_channel_flags <= 63",
            name="ck_servers_system_channel_flags_range",
        ),
        CheckConstraint(
            "invites_paused IN (0, 1)",
            name="ck_servers_invites_paused_bool",
        ),
    )


class ServerMember(Base):
    __tablename__ = "server_members"

    member_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True
    )
    nickname: Mapped[Optional[str]] = mapped_column(String(32))
    pronouns: Mapped[Optional[str]] = mapped_column(String(40))
    avatar_url: Mapped[Optional[str]] = mapped_column(Text)
    banner_url: Mapped[Optional[str]] = mapped_column(Text)
    bio: Mapped[Optional[str]] = mapped_column(Text)
    joined_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )
    pending_verification: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    join_method: Mapped[Optional[str]] = mapped_column(String(32))
    join_source_id: Mapped[Optional[str]] = mapped_column(String(64))
    # Timeout expiry (UTC). When set + in the future, the member can't send
    # messages. NULL means no active timeout. Cleared by setting to NULL.
    communication_disabled_until: Mapped[Optional[datetime]] = mapped_column(DateTime)
    # Last time the member was seen active on Discord (UTC). Backs the Members
    # "Prune" inactivity threshold. NULL = unknown (treated as never-seen).
    last_seen_at: Mapped[Optional[datetime]] = mapped_column(DateTime)

    __table_args__ = (
        UniqueConstraint("server_id", "user_id", name="uniq_server_user"),
        # Guild-scoped inactivity / prune lookups (WHERE server_id = ? ORDER BY
        # last_seen_at) — avoids a table scan as member counts grow.
        Index("idx_server_members_server_last_seen", "server_id", "last_seen_at"),
    )


class MemberSignal(Base):
    """Moderation / risk signals attached to a member (unusual DM, quarantined…)."""

    __tablename__ = "member_signals"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True
    )
    signal_type: Mapped[str] = mapped_column(String(32), nullable=False)
    set_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )
    cleared_at: Mapped[Optional[datetime]] = mapped_column(DateTime)

    __table_args__ = (
        UniqueConstraint("server_id", "user_id", "signal_type", name="uniq_member_signal"),
        CheckConstraint(
            "signal_type IN ('unusual_dm','timed_out','unusual_account','quarantined')",
            name="member_signals_type_check",
        ),
    )


class ServerCategory(Base):
    __tablename__ = "server_categories"

    category_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    position: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))

    __table_args__ = (Index("idx_server_categories_srv", "server_id", "position"),)


class ServerSettings(Base):
    """Misc per-server toggles."""

    __tablename__ = "server_settings"

    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), primary_key=True
    )
    inactivity_kick_days: Mapped[Optional[int]] = mapped_column(Integer)
    audit_log_retention_days: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("45")
    )
    primary_category_id: Mapped[Optional[int]] = mapped_column(Integer)
    preferences: Mapped[Optional[str]] = mapped_column(Text)


class ServerEngagement(Base):
    """Engagement / welcome-channel pointers (separate from settings to keep it tidy)."""

    __tablename__ = "server_engagement"

    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), primary_key=True
    )
    invite_splash_text: Mapped[Optional[str]] = mapped_column(Text)
    welcome_channel_id: Mapped[Optional[int]] = mapped_column(Integer)
    preferences: Mapped[Optional[str]] = mapped_column(Text)
