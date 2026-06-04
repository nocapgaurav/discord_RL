"""Expression ORM models — custom emojis, stickers, sticker packs, soundboard sounds."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class CustomEmoji(Base):
    __tablename__ = "custom_emojis"

    emoji_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(32), nullable=False)
    image_url: Mapped[str] = mapped_column(Text, nullable=False)
    is_animated: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    uploader_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="SET NULL")
    )
    available: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (UniqueConstraint("server_id", "name", name="uniq_emoji_name"),)


class StickerPack(Base):
    __tablename__ = "sticker_packs"

    pack_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text)
    cover_sticker_id: Mapped[Optional[int]] = mapped_column(Integer)
    banner_url: Mapped[Optional[str]] = mapped_column(Text)


class Sticker(Base):
    __tablename__ = "stickers"

    sticker_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    server_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), index=True
    )
    pack_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("sticker_packs.pack_id", ondelete="SET NULL"), index=True
    )
    name: Mapped[str] = mapped_column(String(30), nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text)
    tags: Mapped[Optional[str]] = mapped_column(String(200))
    format_type: Mapped[str] = mapped_column(String(16), nullable=False)
    type: Mapped[str] = mapped_column(String(16), nullable=False)
    asset_url: Mapped[str] = mapped_column(Text, nullable=False)
    available: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    uploader_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="SET NULL")
    )
    sort_value: Mapped[Optional[int]] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        UniqueConstraint("server_id", "name", name="uniq_sticker_per_server"),
        CheckConstraint(
            "format_type IN ('png','apng','lottie','gif')", name="stickers_format_check"
        ),
        CheckConstraint("type IN ('standard','guild')", name="stickers_type_check"),
    )


class SoundboardSound(Base):
    __tablename__ = "soundboard_sounds"

    sound_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    server_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), index=True
    )
    name: Mapped[str] = mapped_column(String(32), nullable=False)
    sound_url: Mapped[str] = mapped_column(Text, nullable=False)
    volume: Mapped[float] = mapped_column(Float, nullable=False, server_default=text("1.0"))
    emoji: Mapped[Optional[str]] = mapped_column(String(64))
    custom_emoji_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("custom_emojis.emoji_id", ondelete="SET NULL")
    )
    available: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    uploader_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        UniqueConstraint("server_id", "name", name="uniq_sound_per_server"),
        CheckConstraint("volume BETWEEN 0 AND 1", name="sound_volume_check"),
    )
