"""Per-(user, guild) notification settings — guild-level mute + notif level +
hide-muted-channels.

Mirrors Discord's `user-guild-settings` top-level object (the channel-level
overrides live in `channel_notification_settings`). Same mute/level shape as the
channel table, plus a guild-only `hide_muted_channels` flag. Sparse: rows are
created only when the user changes a guild's default.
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


class GuildNotificationSetting(Base):
    """One per (user, guild) — sparse: only present when overridden."""

    __tablename__ = "guild_notification_settings"
    __table_args__ = (
        UniqueConstraint("user_id", "server_id", name="uq_guild_notif_user_server"),
        Index("idx_guild_notif_user", "user_id"),
        CheckConstraint(
            "level IN ('all','mentions','nothing')",
            name="ck_guild_notif_level",
        ),
        CheckConstraint("mute_forever IN (0,1)", name="ck_guild_notif_mute_forever_bool"),
        CheckConstraint(
            "hide_muted_channels IN (0,1)", name="ck_guild_notif_hide_muted_bool"
        ),
        CheckConstraint(
            "suppress_everyone IN (0,1)", name="ck_guild_notif_suppress_everyone_bool"
        ),
        CheckConstraint(
            "suppress_roles IN (0,1)", name="ck_guild_notif_suppress_roles_bool"
        ),
        CheckConstraint(
            "suppress_highlights IN (0,1)", name="ck_guild_notif_suppress_highlights_bool"
        ),
        CheckConstraint(
            "mute_new_events IN (0,1)", name="ck_guild_notif_mute_new_events_bool"
        ),
        CheckConstraint(
            "mobile_push IN (0,1)", name="ck_guild_notif_mobile_push_bool"
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("users.user_id", ondelete="CASCADE"),
        nullable=False,
    )
    server_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("servers.server_id", ondelete="CASCADE"),
        nullable=False,
    )
    level: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default=text("'all'")
    )
    mute_until: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    mute_forever: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    hide_muted_channels: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    # Suppress / push toggles (Discord's guild-settings flags). 0/1 booleans.
    suppress_everyone: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    suppress_roles: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    suppress_highlights: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    mute_new_events: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("0")
    )
    # Mobile push defaults ON (Discord default).
    mobile_push: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("1")
    )
