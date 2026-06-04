"""Forum / media-channel tag models.

A forum channel owns up to 20 tag definitions; each forum-post thread can have
multiple tags applied (M:N via ``forum_post_tags``).
"""

from __future__ import annotations

from typing import Optional

from sqlalchemy import ForeignKey, Integer, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class ForumTag(Base):
    __tablename__ = "forum_tags"

    tag_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    channel_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(20), nullable=False)
    emoji: Mapped[Optional[str]] = mapped_column(String(16))
    custom_emoji_id: Mapped[Optional[int]] = mapped_column(
        Integer, ForeignKey("custom_emojis.emoji_id", ondelete="SET NULL")
    )
    moderated: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    position: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))

    __table_args__ = (UniqueConstraint("channel_id", "name", name="uniq_forum_tag_name"),)


class ForumPostTag(Base):
    """Many-to-many: a tag applied to a forum post (i.e. a thread under a forum channel)."""

    __tablename__ = "forum_post_tags"

    channel_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("channels.channel_id", ondelete="CASCADE"), primary_key=True
    )
    tag_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("forum_tags.tag_id", ondelete="CASCADE"), primary_key=True
    )
