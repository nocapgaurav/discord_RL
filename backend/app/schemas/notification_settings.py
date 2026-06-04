"""Pydantic schemas for per-channel notification settings."""

from __future__ import annotations

import datetime as dt
from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import OrmModel

NotifLevel = Literal["category", "all", "mentions", "nothing"]


class ChannelNotificationSettingResponse(OrmModel):
    """Per-(user, channel) notification settings response.

    Mirrors Discord's `channel_overrides[]` entry on user-guild-settings,
    but flattened — we return both the structured fields the UI actually
    consumes (`level`, `mute_until`, `mute_forever`) AND a derived `muted`
    boolean so clients don't re-compute the predicate.
    """

    channel_id: int = Field(
        ...,
        description="The channel these settings apply to.",
        examples=[42, 1024],
    )
    level: NotifLevel = Field(
        default="category",
        description=(
            "Notification level. `category` = inherit the parent category default. "
            "`all` = every message, `mentions` = only @mentions, `nothing` = no notifs."
        ),
        examples=["category", "all", "mentions", "nothing"],
    )
    mute_until: Optional[datetime] = Field(
        default=None,
        description=(
            "UTC timestamp (ISO-8601) the timed-mute expires at. `null` when the "
            "channel is either not muted or muted forever (see `mute_forever`)."
        ),
        examples=[None, "2026-05-28T20:00:00Z"],
    )
    mute_forever: bool = Field(
        default=False,
        description=(
            "True when the user picked 'Until I turn it back on' — `mute_until` is "
            "ignored while this is true. Maps to Discord's mute_config.selected_time_window = -1."
        ),
        examples=[False, True],
    )
    muted: bool = Field(
        ...,
        description=(
            "Server-derived: True iff the channel is currently muted "
            "(`mute_forever` OR `mute_until` in the future). Clients should "
            "still treat the underlying fields as canonical."
        ),
        examples=[False, True],
    )

    @field_validator("mute_until", mode="after")
    @classmethod
    def mute_until_must_be_utc(cls, value: Optional[datetime]) -> Optional[datetime]:
        """Normalise to timezone-aware UTC.

        DB columns are declared as ``DateTime`` (without ``timezone=True``), so
        SQLAlchemy hands back **naive** datetimes that are UTC by project
        convention (see CLAUDE.md §10). Tag them with UTC tzinfo on read.
        Reject only datetimes whose offset is non-zero — those would silently
        misrepresent the stored UTC value.
        """
        if value is None:
            return value
        if value.tzinfo is None:
            return value.replace(tzinfo=dt.timezone.utc)
        if value.utcoffset() != dt.timedelta(0):
            raise ValueError("mute_until must be a UTC datetime (utcoffset must be zero).")
        return value


class ChannelNotificationSettingUpdate(BaseModel):
    """PUT payload — replaces the entire row for (current user, channel).

    All fields optional so the client can update just `level` without
    sending a stale mute state (or vice versa). Omitted fields keep their
    current value; an explicit `null` on `mute_until` clears the timed mute.
    """

    level: Optional[NotifLevel] = Field(
        default=None,
        description="See response schema.",
        examples=["all", "mentions"],
    )
    mute_until: Optional[datetime] = Field(
        default=None,
        description=(
            "Set to a UTC timestamp to apply a timed mute; set to null AND "
            "`mute_forever=false` to clear the mute. Omit to leave unchanged."
        ),
        examples=[None, "2026-05-28T20:00:00Z"],
    )
    mute_forever: Optional[bool] = Field(
        default=None,
        description="Set to true for 'Until I turn it back on'; false to clear.",
        examples=[True, False],
    )

    @field_validator("mute_until", mode="after")
    @classmethod
    def mute_until_must_be_utc(cls, value: Optional[datetime]) -> Optional[datetime]:
        """Reject naive datetimes and non-UTC offsets on inbound PUT payloads.

        Clients are required to send UTC ISO-8601 timestamps (e.g.
        ``2026-05-28T20:00:00Z``). This validator normalises timezone-aware UTC
        inputs and raises for naive or non-UTC inputs so the 'UTC timestamp'
        contract in the field description is enforced at the schema boundary.
        """
        if value is None:
            return value
        if value.tzinfo is None:
            raise ValueError("mute_until must be a timezone-aware UTC datetime (received naive datetime).")
        if value.utcoffset() != dt.timedelta(0):
            raise ValueError("mute_until must be a UTC datetime (utcoffset must be zero).")
        return value


# Guild-level notif level has no `category` option (a guild IS the top level).
GuildNotifLevel = Literal["all", "mentions", "nothing"]


class GuildNotificationSettingResponse(OrmModel):
    """Per-(user, guild) notification settings — the server-rail right-click
    menu's Mute Server / Notification Settings / Hide Muted Channels. Mirrors
    Discord's `user-guild-settings` top-level object."""

    server_id: int = Field(
        ..., description="The guild these settings apply to.", examples=[1, 42]
    )
    level: GuildNotifLevel = Field(
        default="all",
        description=(
            "Server-wide notification level: `all` = every message, "
            "`mentions` = only @mentions, `nothing` = no notifications."
        ),
        examples=["all", "mentions", "nothing"],
    )
    mute_until: Optional[datetime] = Field(
        default=None,
        description=(
            "UTC ISO-8601 timestamp the timed mute expires at. `null` when not "
            "muted or muted forever (see `mute_forever`)."
        ),
        examples=[None, "2026-06-01T20:00:00Z"],
    )
    mute_forever: bool = Field(
        default=False,
        description="True for 'Until I turn it back on' — `mute_until` is ignored while true.",
        examples=[False, True],
    )
    muted: bool = Field(
        ...,
        description="Server-derived: `mute_forever` OR `mute_until` in the future.",
        examples=[False, True],
    )
    hide_muted_channels: bool = Field(
        default=False,
        description="When true, muted channels are hidden from this guild's channel list.",
        examples=[False, True],
    )
    suppress_everyone: bool = Field(
        default=False, description="Suppress @everyone and @here pings.", examples=[False, True]
    )
    suppress_roles: bool = Field(
        default=False, description="Suppress all role @mentions.", examples=[False, True]
    )
    suppress_highlights: bool = Field(
        default=False, description="Suppress Highlights notifications.", examples=[False, True]
    )
    mute_new_events: bool = Field(
        default=False, description="Mute notifications for new scheduled events.", examples=[False, True]
    )
    mobile_push: bool = Field(
        default=True, description="Mobile push notifications (defaults on).", examples=[True, False]
    )

    @field_validator("mute_until", mode="after")
    @classmethod
    def mute_until_must_be_utc(cls, value: Optional[datetime]) -> Optional[datetime]:
        if value is None:
            return value
        if value.tzinfo is None:
            return value.replace(tzinfo=dt.timezone.utc)
        if value.utcoffset() != dt.timedelta(0):
            raise ValueError("mute_until must be a UTC datetime (utcoffset must be zero).")
        return value


class GuildNotificationSettingUpdate(BaseModel):
    """PUT payload — all fields optional; omitted fields keep their value."""

    level: Optional[GuildNotifLevel] = Field(
        default=None, description="See response schema.", examples=["all", "mentions"]
    )
    mute_until: Optional[datetime] = Field(
        default=None,
        description=(
            "UTC timestamp to apply a timed mute; null + `mute_forever=false` "
            "clears the mute. Omit to leave unchanged."
        ),
        examples=[None, "2026-06-01T20:00:00Z"],
    )
    mute_forever: Optional[bool] = Field(
        default=None,
        description="True for 'Until I turn it back on'; false to clear.",
        examples=[True, False],
    )
    hide_muted_channels: Optional[bool] = Field(
        default=None,
        description="Toggle hiding muted channels in this guild's channel list.",
        examples=[True, False],
    )
    suppress_everyone: Optional[bool] = Field(default=None, description="See response.")
    suppress_roles: Optional[bool] = Field(default=None, description="See response.")
    suppress_highlights: Optional[bool] = Field(default=None, description="See response.")
    mute_new_events: Optional[bool] = Field(default=None, description="See response.")
    mobile_push: Optional[bool] = Field(default=None, description="See response.")

    @field_validator("mute_until", mode="after")
    @classmethod
    def mute_until_must_be_utc(cls, value: Optional[datetime]) -> Optional[datetime]:
        if value is None:
            return value
        if value.tzinfo is None:
            raise ValueError("mute_until must be a timezone-aware UTC datetime (received naive datetime).")
        if value.utcoffset() != dt.timedelta(0):
            raise ValueError("mute_until must be a UTC datetime (utcoffset must be zero).")
        return value
