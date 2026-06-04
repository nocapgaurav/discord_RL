"""Poll ORM models — polls live in messages."""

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
)
from sqlalchemy import text as sa_text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Poll(Base):
    __tablename__ = "polls"

    poll_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    message_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("messages.message_id", ondelete="CASCADE"), nullable=False, index=True
    )
    question_text: Mapped[str] = mapped_column(String(300), nullable=False)
    allow_multiselect: Mapped[int] = mapped_column(Integer, nullable=False, server_default=sa_text("0"))
    layout_type: Mapped[int] = mapped_column(Integer, nullable=False, server_default=sa_text("1"))
    expires_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    is_finalized: Mapped[int] = mapped_column(Integer, nullable=False, server_default=sa_text("0"))

    __table_args__ = (UniqueConstraint("message_id", name="uniq_poll_per_message"),)


class PollAnswer(Base):
    __tablename__ = "poll_answers"

    answer_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    poll_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("polls.poll_id", ondelete="CASCADE"), nullable=False, index=True
    )
    ordinal: Mapped[int] = mapped_column(Integer, nullable=False)
    text: Mapped[str] = mapped_column(String(55), nullable=False)
    emoji: Mapped[Optional[str]] = mapped_column(String(64))
    custom_emoji_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("custom_emojis.emoji_id", ondelete="SET NULL")
    )

    __table_args__ = (
        UniqueConstraint("poll_id", "ordinal", name="uniq_poll_answer_ordinal"),
        CheckConstraint("ordinal BETWEEN 1 AND 10", name="poll_answers_ordinal_check"),
    )


class PollVote(Base):
    __tablename__ = "poll_votes"

    poll_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("polls.poll_id", ondelete="CASCADE"), primary_key=True
    )
    answer_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("poll_answers.answer_id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    voted_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=sa_text("CURRENT_TIMESTAMP")
    )
