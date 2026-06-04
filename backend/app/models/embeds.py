"""Message embed ORM model (link previews + rich embeds)."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, Text, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class MessageEmbed(Base):
    """Rich embed / link preview attached to a message."""

    __tablename__ = "message_embeds"

    embed_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    message_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("messages.message_id", ondelete="CASCADE"), nullable=False, index=True
    )
    embed_type: Mapped[str] = mapped_column(
        String(32), nullable=False, server_default=text("'link'")
    )
    title: Mapped[Optional[str]] = mapped_column(String(256))
    description: Mapped[Optional[str]] = mapped_column(Text)
    url: Mapped[Optional[str]] = mapped_column(Text)
    color: Mapped[Optional[int]] = mapped_column(Integer)
    timestamp: Mapped[Optional[datetime]] = mapped_column(DateTime)
    provider_name: Mapped[Optional[str]] = mapped_column(String(128))
    provider_url: Mapped[Optional[str]] = mapped_column(Text)
    author_name: Mapped[Optional[str]] = mapped_column(String(256))
    author_url: Mapped[Optional[str]] = mapped_column(Text)
    author_icon_url: Mapped[Optional[str]] = mapped_column(Text)
    footer_text: Mapped[Optional[str]] = mapped_column(String(2048))
    footer_icon_url: Mapped[Optional[str]] = mapped_column(Text)
    image_url: Mapped[Optional[str]] = mapped_column(Text)
    image_width: Mapped[Optional[int]] = mapped_column(Integer)
    image_height: Mapped[Optional[int]] = mapped_column(Integer)
    thumbnail_url: Mapped[Optional[str]] = mapped_column(Text)
    video_url: Mapped[Optional[str]] = mapped_column(Text)
    fields_json: Mapped[Optional[str]] = mapped_column(Text)

    __table_args__ = (
        CheckConstraint(
            "embed_type IN ('rich','image','video','gifv','article','link','poll_result')",
            name="message_embeds_type_check",
        ),
    )
