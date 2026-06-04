"""Server boost levels (lookup catalog) + per-user boost slots."""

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
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ServerBoostLevel(Base):
    """Catalog of the 4 boost levels and the perks each unlocks."""

    __tablename__ = "server_boost_levels"

    level: Mapped[int] = mapped_column(Integer, primary_key=True)
    boosts_required: Mapped[int] = mapped_column(Integer, nullable=False)
    emoji_slots: Mapped[int] = mapped_column(Integer, nullable=False)
    sticker_slots: Mapped[int] = mapped_column(Integer, nullable=False)
    soundboard_slots: Mapped[int] = mapped_column(Integer, nullable=False)
    audio_bitrate_kbps: Mapped[int] = mapped_column(Integer, nullable=False)
    upload_limit_mb: Mapped[int] = mapped_column(Integer, nullable=False)
    stream_quality: Mapped[str] = mapped_column(String(16), nullable=False)
    banner_static: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    banner_animated: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    custom_role_icons: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    vanity_url_allowed: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    animated_server_icon: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    custom_invite_background: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )

    __table_args__ = (CheckConstraint("level BETWEEN 0 AND 3", name="boost_level_check"),)


class ServerBoost(Base):
    """A user's boost slot applied to a server."""

    __tablename__ = "server_boosts"

    boost_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False
    )
    slot_index: Mapped[int] = mapped_column(Integer, nullable=False)
    is_active: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    started_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )
    ends_at: Mapped[Optional[datetime]] = mapped_column(DateTime)

    __table_args__ = (
        UniqueConstraint("user_id", "slot_index", "is_active", name="uniq_user_active_slot"),
        Index("idx_server_boosts_server", "server_id"),
        CheckConstraint("slot_index IN (1,2)", name="boost_slot_check"),
    )
