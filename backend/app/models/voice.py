"""Voice presence ORM models."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import DateTime, ForeignKey, Integer, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class VoiceState(Base):
    """Current voice / stage state for a user (one row per user)."""

    __tablename__ = "voice_states"

    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    channel_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="SET NULL"), index=True
    )
    server_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="SET NULL")
    )
    session_id: Mapped[Optional[str]] = mapped_column(String(64))
    is_deaf: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    is_mute: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    self_deaf: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    self_mute: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    self_video: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    self_stream: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    suppress: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    request_to_speak_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        server_default=text("CURRENT_TIMESTAMP"),
    )


class VoiceParticipant(Base):
    """Append-only voice session history (join → leave)."""

    __tablename__ = "voice_participants"

    participant_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    channel_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True
    )
    joined_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )
    left_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
