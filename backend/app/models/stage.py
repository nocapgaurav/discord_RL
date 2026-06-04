"""Stage channel live-instance model.

A ``stage_instances`` row exists only while a stage channel is currently live.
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
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class StageInstance(Base):
    __tablename__ = "stage_instances"

    stage_instance_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    channel_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), nullable=False
    )
    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), nullable=False, index=True
    )
    topic: Mapped[str] = mapped_column(String(120), nullable=False)
    privacy_level: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default=text("'guild_only'")
    )
    scheduled_event_id: Mapped[Optional[int]] = mapped_column(Integer)
    started_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        UniqueConstraint("channel_id", name="uniq_stage_per_channel"),
        CheckConstraint(
            "privacy_level IN ('public','guild_only')", name="stage_instances_privacy_check"
        ),
    )
