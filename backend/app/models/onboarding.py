"""Welcome screen, onboarding flow, and server-guide ORM models."""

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


class WelcomeScreen(Base):
    __tablename__ = "welcome_screen"

    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), primary_key=True
    )
    description: Mapped[Optional[str]] = mapped_column(Text)
    enabled: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))


class WelcomeChannel(Base):
    __tablename__ = "welcome_channels"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), nullable=False, index=True
    )
    channel_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), nullable=False
    )
    description: Mapped[str] = mapped_column(Text, nullable=False)
    emoji: Mapped[Optional[str]] = mapped_column(String(64))
    custom_emoji_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("custom_emojis.emoji_id", ondelete="SET NULL")
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))


class Onboarding(Base):
    __tablename__ = "onboarding"

    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), primary_key=True
    )
    enabled: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    mode: Mapped[str] = mapped_column(String(16), nullable=False, server_default=text("'default'"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        CheckConstraint("mode IN ('default','advanced')", name="onboarding_mode_check"),
    )


class OnboardingPrompt(Base):
    __tablename__ = "onboarding_prompts"

    prompt_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(100), nullable=False)
    prompt_type: Mapped[str] = mapped_column(String(16), nullable=False)
    single_select: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    required: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    in_onboarding: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    position: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))

    __table_args__ = (
        CheckConstraint(
            "prompt_type IN ('multi_choice','dropdown')", name="onboarding_prompts_type_check"
        ),
    )


class OnboardingOption(Base):
    __tablename__ = "onboarding_options"

    option_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    prompt_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("onboarding_prompts.prompt_id", ondelete="CASCADE"),
        nullable=False, index=True,
    )
    title: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text)
    emoji: Mapped[Optional[str]] = mapped_column(String(64))
    custom_emoji_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("custom_emojis.emoji_id", ondelete="SET NULL")
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))


class OnboardingOptionRole(Base):
    __tablename__ = "onboarding_option_roles"

    option_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("onboarding_options.option_id", ondelete="CASCADE"), primary_key=True
    )
    role_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("roles.role_id", ondelete="CASCADE"), primary_key=True
    )


class OnboardingOptionChannel(Base):
    __tablename__ = "onboarding_option_channels"

    option_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("onboarding_options.option_id", ondelete="CASCADE"), primary_key=True
    )
    channel_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), primary_key=True
    )


class OnboardingDefaultChannel(Base):
    __tablename__ = "onboarding_default_channels"

    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), primary_key=True
    )
    channel_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), primary_key=True
    )


class ServerGuide(Base):
    __tablename__ = "server_guide"

    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), primary_key=True
    )
    enabled: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    resources: Mapped[Optional[str]] = mapped_column(Text)  # JSON
    new_member_actions: Mapped[Optional[str]] = mapped_column(Text)  # JSON
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        server_default=text("CURRENT_TIMESTAMP"),
    )
