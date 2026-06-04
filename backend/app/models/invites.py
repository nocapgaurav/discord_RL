"""Invites, vanity URLs, server templates, server discovery."""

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
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Invite(Base):
    __tablename__ = "invites"

    invite_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    code: Mapped[str] = mapped_column(String(32), nullable=False, unique=True)
    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), nullable=False, index=True
    )
    channel_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), nullable=False, index=True
    )
    inviter_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="SET NULL")
    )
    uses: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    max_uses: Mapped[Optional[int]] = mapped_column(Integer)
    max_age_secs: Mapped[Optional[int]] = mapped_column(Integer)
    temporary: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    target_type: Mapped[Optional[str]] = mapped_column(String(32))
    target_user_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="SET NULL")
    )
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        CheckConstraint(
            "target_type IS NULL OR target_type IN ('stream','embedded_application')",
            name="invites_target_type_check",
        ),
    )


class VanityUrl(Base):
    __tablename__ = "vanity_urls"

    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), primary_key=True
    )
    code: Mapped[str] = mapped_column(String(32), nullable=False, unique=True)
    uses: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    set_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )


class ServerTemplate(Base):
    __tablename__ = "server_templates"

    template_code: Mapped[str] = mapped_column(String(32), primary_key=True)
    source_server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), nullable=False
    )
    creator_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text)
    usage_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    is_dirty: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    serialized_snapshot: Mapped[str] = mapped_column(Text, nullable=False)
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


class ServerDiscovery(Base):
    __tablename__ = "server_discovery"

    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), primary_key=True
    )
    primary_category: Mapped[Optional[str]] = mapped_column(String(64))
    keywords: Mapped[Optional[str]] = mapped_column(Text)
    emoji_discoverability_enabled: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    is_published: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    published_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
