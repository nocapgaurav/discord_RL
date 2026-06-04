"""Reactions on messages — unicode emoji or custom emoji."""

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


class Reaction(Base):
    """A single user's reaction on a message.

    Exactly one of ``unicode_emoji`` or ``custom_emoji_id`` must be set.
    """

    __tablename__ = "reactions"

    reaction_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    message_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("messages.message_id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False, index=True
    )
    unicode_emoji: Mapped[Optional[str]] = mapped_column(String(64))
    custom_emoji_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("custom_emojis.emoji_id", ondelete="SET NULL")
    )
    is_burst: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        Index("idx_reactions_msg", "message_id"),
        UniqueConstraint(
            "message_id", "user_id", "unicode_emoji", "custom_emoji_id",
            name="uniq_reaction_per_user_per_emoji",
        ),
        CheckConstraint(
            "(unicode_emoji IS NULL) <> (custom_emoji_id IS NULL)",
            name="reactions_exactly_one_emoji",
        ),
    )
