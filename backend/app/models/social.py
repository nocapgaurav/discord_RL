"""Social graph ORM models — friends, blocks, ignores, private notes."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, Text, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Friend(Base):
    """Friendship row.

    Stored once per pair with ``user_id1 < user_id2`` to keep the table compact.
    Application code is responsible for swapping the pair on insert/lookup.
    """

    __tablename__ = "friends"

    user_id1: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    user_id2: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    status: Mapped[str] = mapped_column(String(16), nullable=False, server_default=text("'pending'"))
    action_user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), nullable=False
    )
    is_favorite_for_user1: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    is_favorite_for_user2: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        server_default=text("CURRENT_TIMESTAMP"),
        index=True,
    )

    __table_args__ = (
        CheckConstraint("user_id1 < user_id2", name="friends_pair_ordered"),
        CheckConstraint("status IN ('pending','accepted')", name="friends_status_check"),
    )


class Block(Base):
    """Directional block: blocker hides content from blocked."""

    __tablename__ = "blocks"

    blocker_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    blocked_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        CheckConstraint("blocker_id <> blocked_id", name="blocks_no_self_block"),
    )


class IgnoredUser(Base):
    """Softer than block — caller-side mute of another user."""

    __tablename__ = "ignored_users"

    ignorer_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    ignored_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )


class UserNote(Base):
    """Private per-user metadata that ``author_id`` keeps about ``target_id``:
    a free-text note (256-char max) and an optional personal *friend nickname*
    (32-char max). Both are visible only to the author and never exposed to the
    target. The friend nickname mirrors Discord's "Add Friend Nickname" — a
    private alias shown to the author in their own DM list."""

    __tablename__ = "user_notes"

    author_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    target_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    note: Mapped[str] = mapped_column(Text, nullable=False)
    # Private friend nickname (Discord's "Add Friend Nickname"). NULL when unset;
    # capped at 32 chars to match Discord's friend-nickname limit.
    nickname: Mapped[str | None] = mapped_column(String(32), nullable=True)
    # Server the friend nickname was first set from ("first-set-wins"). Lets the
    # DM header's "AKA <real name>" tooltip name that server. NULL when the
    # nickname was never set, or the source server was deleted (SET NULL).
    source_server_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("servers.server_id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        server_default=text("CURRENT_TIMESTAMP"),
    )
