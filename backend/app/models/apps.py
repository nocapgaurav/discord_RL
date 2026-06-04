"""Application, webhook, and integration ORM models."""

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
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Application(Base):
    __tablename__ = "applications"

    application_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    icon_url: Mapped[Optional[str]] = mapped_column(Text)
    description: Mapped[Optional[str]] = mapped_column(Text)
    bot_user_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="SET NULL")
    )
    is_verified: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )


class Webhook(Base):
    __tablename__ = "webhooks"

    webhook_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    type: Mapped[str] = mapped_column(String(32), nullable=False, server_default=text("'incoming'"))
    server_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), index=True
    )
    channel_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), index=True
    )
    creator_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="SET NULL")
    )
    name: Mapped[Optional[str]] = mapped_column(String(80))
    avatar_url: Mapped[Optional[str]] = mapped_column(Text)
    token: Mapped[Optional[str]] = mapped_column(String(128))
    application_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("applications.application_id", ondelete="SET NULL")
    )
    source_server_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="SET NULL")
    )
    source_channel_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        CheckConstraint(
            "type IN ('incoming','channel_follower','application')",
            name="webhooks_type_check",
        ),
    )


class Integration(Base):
    __tablename__ = "integrations"

    integration_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), nullable=False, index=True
    )
    application_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("applications.application_id", ondelete="SET NULL")
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    type: Mapped[str] = mapped_column(String(32), nullable=False)
    enabled: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    syncing: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    expire_behavior: Mapped[Optional[str]] = mapped_column(String(32))
    expire_grace_period: Mapped[Optional[int]] = mapped_column(Integer)
    user_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="SET NULL")
    )
    account_name: Mapped[Optional[str]] = mapped_column(String(128))
    account_id: Mapped[Optional[str]] = mapped_column(String(128))
    installed_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        UniqueConstraint("server_id", "application_id", name="uniq_integration_per_server_app"),
        CheckConstraint(
            "type IN ('discord','twitch','youtube','spotify','webhook')",
            name="integrations_type_check",
        ),
        CheckConstraint(
            "expire_behavior IS NULL OR expire_behavior IN ('remove_role','kick')",
            name="integrations_expire_check",
        ),
    )
