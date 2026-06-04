"""User and user-profile ORM models.

Tables in this module:
- ``users``                    — root account row
- ``user_profile``             — extended profile (decorations, accent, hypesquad)
- ``custom_status``            — current "playing" / status text
- ``user_avatar_decoration``   — Nitro avatar frame
- ``user_badges``              — earned profile badges (Nitro, HypeSquad, …)
- ``user_connections``         — OAuth-style connected accounts (Twitch, GitHub, …)
- ``user_devices``             — known session devices

See Discord API docs (resources/user) for the upstream shape.
"""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy import text as sa_text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class User(Base):
    """Root user account."""

    __tablename__ = "users"

    user_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(32), nullable=False, unique=True, index=True)
    display_name: Mapped[Optional[str]] = mapped_column(String(32))
    email: Mapped[str] = mapped_column(String(254), nullable=False, unique=True)
    email_verified: Mapped[int] = mapped_column(Integer, nullable=False, server_default=sa_text("0"))
    phone: Mapped[Optional[str]] = mapped_column(String(32))
    phone_verified: Mapped[int] = mapped_column(Integer, nullable=False, server_default=sa_text("0"))
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False, server_default=sa_text("''"))
    avatar_url: Mapped[Optional[str]] = mapped_column(Text)
    banner_url: Mapped[Optional[str]] = mapped_column(Text)
    banner_color: Mapped[Optional[str]] = mapped_column(String(7))
    bio: Mapped[Optional[str]] = mapped_column(Text)
    pronouns: Mapped[Optional[str]] = mapped_column(String(40))
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default=sa_text("'offline'")
    )
    account_created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=sa_text("CURRENT_TIMESTAMP")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=sa_text("CURRENT_TIMESTAMP")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        server_default=sa_text("CURRENT_TIMESTAMP"),
    )
    deleted_at: Mapped[Optional[datetime]] = mapped_column(DateTime)

    __table_args__ = (
        CheckConstraint(
            "status IN ('online','idle','dnd','invisible','offline')",
            name="users_status_check",
        ),
    )


class UserProfile(Base):
    """1:1 extension table — extended Nitro / cosmetic profile attributes."""

    __tablename__ = "user_profile"

    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    profile_effect: Mapped[Optional[str]] = mapped_column(String(64))
    avatar_decoration_asset: Mapped[Optional[str]] = mapped_column(Text)
    accent_color: Mapped[Optional[str]] = mapped_column(String(7))
    legacy_username: Mapped[Optional[str]] = mapped_column(String(32))
    hypesquad_house: Mapped[Optional[str]] = mapped_column(String(16))
    show_legacy_badge: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=sa_text("1")
    )
    server_tag_guild_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="SET NULL"), index=True
    )

    __table_args__ = (
        CheckConstraint(
            "hypesquad_house IS NULL OR hypesquad_house IN ('bravery','brilliance','balance')",
            name="user_profile_hypesquad_check",
        ),
    )


class CustomStatus(Base):
    """Current custom status (text + emoji + optional expiry)."""

    __tablename__ = "custom_status"

    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    text: Mapped[Optional[str]] = mapped_column(String(128))
    emoji: Mapped[Optional[str]] = mapped_column(String(64))
    custom_emoji_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("custom_emojis.emoji_id", ondelete="SET NULL"), index=True
    )
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        server_default=sa_text("CURRENT_TIMESTAMP"),
    )


class UserAvatarDecoration(Base):
    """Currently-applied avatar frame decoration (Nitro)."""

    __tablename__ = "user_avatar_decoration"

    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    sku_id: Mapped[str] = mapped_column(String(64), nullable=False)
    asset: Mapped[str] = mapped_column(Text, nullable=False)
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime)


class UserBadge(Base):
    """A single profile badge earned by a user (Nitro, HypeSquad, etc.)."""

    __tablename__ = "user_badges"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True
    )
    badge_key: Mapped[str] = mapped_column(String(64), nullable=False)
    granted_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=sa_text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (UniqueConstraint("user_id", "badge_key", name="uniq_user_badge"),)


class UserConnection(Base):
    """OAuth-style connection (Twitch, YouTube, GitHub, …)."""

    __tablename__ = "user_connections"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True
    )
    provider: Mapped[str] = mapped_column(String(32), nullable=False)
    external_id: Mapped[str] = mapped_column(String(128), nullable=False)
    display_name: Mapped[Optional[str]] = mapped_column(String(128))
    verified: Mapped[int] = mapped_column(Integer, nullable=False, server_default=sa_text("0"))
    visibility: Mapped[int] = mapped_column(Integer, nullable=False, server_default=sa_text("1"))
    show_activity: Mapped[int] = mapped_column(Integer, nullable=False, server_default=sa_text("1"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=sa_text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        UniqueConstraint("provider", "external_id", name="uniq_provider_external"),
        CheckConstraint(
            "provider IN ('twitch','youtube','spotify','steam','github','xbox','playstation','reddit','tiktok','battlenet','epicgames','riotgames','paypal','crunchyroll','ebay')",
            name="user_connections_provider_check",
        ),
    )


class UserDevice(Base):
    """Known session device for a user (used by streamer-mode IP masking, etc.)."""

    __tablename__ = "user_devices"

    device_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True
    )
    device_name: Mapped[Optional[str]] = mapped_column(String(128))
    platform: Mapped[Optional[str]] = mapped_column(String(32))
    ip_hash: Mapped[Optional[str]] = mapped_column(String(64))
    last_seen: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=sa_text("CURRENT_TIMESTAMP")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=sa_text("CURRENT_TIMESTAMP")
    )
