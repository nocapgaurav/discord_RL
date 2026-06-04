"""Per-(user, channel) notification settings — mute state + notif level.

Mirrors Discord's `user-guild-settings.channel_overrides[]` shape
(see Discord API docs: resources/user#get-user-guild-settings):

- ``message_notifications`` (0=all, 1=mentions, 2=nothing, 3=parent default)
  is exposed here as the string ``level`` (`all` / `mentions` / `nothing` /
  `category`) — easier to read in the API and at rest, and trivial to map.
- ``muted`` (bool) + ``mute_config { selected_time_window, end_time }`` is
  represented by two columns:
    ``mute_until``    — future timestamp the mute expires at, OR null.
    ``mute_forever``  — 1 = muted indefinitely ("Until I turn it back on");
                       0 = use ``mute_until``.
  Combined: ``is_muted = mute_forever or (mute_until and mute_until > now())``.

Rows are only created when the user changes the default — defaults are
returned by the API when no row exists, which keeps the table sparse.

The ``hidden`` column piggy-backs on the same sparse per-(user, channel)
override entry — it mirrors the channel-browser opt-in state (1 = the user
has unchecked this channel in Browse Channels, so it is hidden from their
sidebar). Default 0 (visible); a row is upserted only on opt-out.
"""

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


class ChannelNotificationSetting(Base):
    """One per (user, channel) — sparse: only present when overridden."""

    __tablename__ = "channel_notification_settings"
    __table_args__ = (
        UniqueConstraint("user_id", "channel_id", name="uq_ch_notif_user_channel"),
        Index("idx_ch_notif_user", "user_id"),
        Index("idx_ch_notif_channel", "channel_id"),
        CheckConstraint(
            "level IN ('category','all','mentions','nothing')",
            name="ck_ch_notif_level",
        ),
        CheckConstraint(
            "mute_forever IN (0,1)",
            name="ck_ch_notif_mute_forever_bool",
        ),
        CheckConstraint(
            "hidden IN (0,1)",
            name="ck_ch_notif_hidden_bool",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.user_id", ondelete="CASCADE"),
        nullable=False,
    )
    channel_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("channels.channel_id", ondelete="CASCADE"),
        nullable=False,
    )
    level: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default=text("'category'")
    )
    mute_until: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    mute_forever: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    # Browse-Channels opt-out: 1 = user unchecked this channel (hidden from
    # their sidebar). Sparse — defaults to 0 (visible) when no row exists.
    hidden: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )


class UserCategoryFollow(Base):
    """Per-(user, category) follow state for the channel browser.

    A row with ``followed=1`` means the user has toggled "Follow Category"
    in Browse Channels — opting into every channel under that category.
    Sparse: no row = not following. Mirrors the same sparse-override pattern
    as :class:`ChannelNotificationSetting`.
    """

    __tablename__ = "user_category_follows"
    __table_args__ = (
        UniqueConstraint(
            "user_id", "category_id", name="uq_cat_follow_user_category"
        ),
        Index("idx_cat_follow_user", "user_id"),
        Index("idx_cat_follow_category", "category_id"),
        CheckConstraint("followed IN (0,1)", name="ck_cat_follow_bool"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.user_id", ondelete="CASCADE"),
        nullable=False,
    )
    category_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("server_categories.category_id", ondelete="CASCADE"),
        nullable=False,
    )
    followed: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
