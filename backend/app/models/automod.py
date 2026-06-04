"""AutoMod rule / action / exemption ORM models."""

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


class AutomodRule(Base):
    __tablename__ = "automod_rules"

    rule_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), nullable=False, index=True
    )
    creator_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    event_type: Mapped[str] = mapped_column(String(32), nullable=False)
    trigger_type: Mapped[str] = mapped_column(String(32), nullable=False)
    trigger_metadata: Mapped[Optional[str]] = mapped_column(Text)  # JSON
    enabled: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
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
            "event_type IN ('message_send','member_update')",
            name="automod_event_check",
        ),
        CheckConstraint(
            "trigger_type IN ('keyword','spam','keyword_preset','mention_spam','member_profile','harmful_link')",
            name="automod_trigger_check",
        ),
    )


class AutomodAction(Base):
    __tablename__ = "automod_actions"

    action_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    rule_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("automod_rules.rule_id", ondelete="CASCADE"), nullable=False, index=True
    )
    action_type: Mapped[str] = mapped_column(String(32), nullable=False)
    metadata_json: Mapped[Optional[str]] = mapped_column("metadata", Text)

    __table_args__ = (
        CheckConstraint(
            "action_type IN ('block_message','send_alert','timeout','block_member_interaction')",
            name="automod_actions_type_check",
        ),
    )


class AutomodExemption(Base):
    __tablename__ = "automod_exemptions"

    rule_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("automod_rules.rule_id", ondelete="CASCADE"), primary_key=True
    )
    kind: Mapped[str] = mapped_column(String(16), primary_key=True)
    ref_id: Mapped[int] = mapped_column(Integer, primary_key=True)

    __table_args__ = (
        CheckConstraint("kind IN ('role','channel')", name="automod_exempt_kind_check"),
    )
