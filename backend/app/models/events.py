"""Scheduled events + RSVPs."""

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


class ScheduledEvent(Base):
    __tablename__ = "scheduled_events"

    event_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), nullable=False, index=True
    )
    channel_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="SET NULL")
    )
    creator_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="RESTRICT"), nullable=False
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text)
    scheduled_start_time: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    scheduled_end_time: Mapped[Optional[datetime]] = mapped_column(DateTime)
    privacy_level: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default=text("'guild_only'")
    )
    status: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default=text("'scheduled'")
    )
    entity_type: Mapped[str] = mapped_column(String(16), nullable=False)
    entity_metadata_location: Mapped[Optional[str]] = mapped_column(String(255))
    user_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    image_url: Mapped[Optional[str]] = mapped_column(Text)
    recurrence_rule: Mapped[Optional[str]] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        CheckConstraint(
            "privacy_level IN ('guild_only','public')",
            name="scheduled_events_privacy_check",
        ),
        CheckConstraint(
            "status IN ('scheduled','active','completed','canceled')",
            name="scheduled_events_status_check",
        ),
        CheckConstraint(
            "entity_type IN ('stage','voice','external')",
            name="scheduled_events_entity_check",
        ),
    )


class EventRsvp(Base):
    __tablename__ = "event_rsvps"

    event_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("scheduled_events.event_id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    rsvp_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )
