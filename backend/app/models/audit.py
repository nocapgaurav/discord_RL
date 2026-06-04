"""Audit log ORM model — 45-day retention enforced by the migration / app layer."""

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
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

_TARGET_TYPES = (
    "server",
    "channel",
    "channel_overwrite",
    "member",
    "member_role",
    "role",
    "invite",
    "thread",
    "webhook",
    "emoji",
    "sticker",
    "soundboard",
    "message",
    "integration",
    "stage",
    "scheduled_event",
    "automod",
    "customization",
    "onboarding",
    "server_guide",
    "voice_status",
    "home_feature",
    "command_permission",
)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    log_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    server_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE")
    )
    actor_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=False
    )
    target_type: Mapped[str] = mapped_column(String(32), nullable=False)
    target_id: Mapped[Optional[int]] = mapped_column(Integer)
    action_type: Mapped[str] = mapped_column(String(64), nullable=False)
    reason: Mapped[Optional[str]] = mapped_column(Text)
    changes: Mapped[Optional[str]] = mapped_column(Text)  # JSON [{key, old, new}]
    metadata_json: Mapped[Optional[str]] = mapped_column("metadata", Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        Index("idx_audit_server_recent", "server_id", "created_at"),
        Index("idx_audit_actor", "actor_id"),
        Index("idx_audit_target", "target_type", "target_id"),
        CheckConstraint(
            "target_type IN (" + ",".join(repr(t) for t in _TARGET_TYPES) + ")",
            name="audit_logs_target_check",
        ),
    )
