"""GET / PUT endpoints for per-channel notification settings (current user).

Discord's analog lives on user-guild-settings (per-channel overrides in a big
nested object). We expose it as a focused per-channel resource since the UI
only ever reads/writes one channel at a time, and the rows are sparse.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import DbSession
from app.config import settings
from app.models import (
    Channel,
    ChannelNotificationSetting,
    GuildNotificationSetting,
    Server,
)
from app.schemas.common import ErrorResponse
from app.schemas.notification_settings import (
    ChannelNotificationSettingResponse,
    ChannelNotificationSettingUpdate,
    GuildNotificationSettingResponse,
    GuildNotificationSettingUpdate,
)

router = APIRouter(tags=["ChannelNotificationSettings"])


def _row_to_response(
    channel_id: int, row: Optional[ChannelNotificationSetting]
) -> ChannelNotificationSettingResponse:
    """Serialize — using defaults when no row exists yet.

    `muted` is derived: forever-mute beats timed-mute beats not-muted. The
    timed-mute comparison is timezone-aware to avoid a naive/aware mismatch.
    """
    if row is None:
        return ChannelNotificationSettingResponse(
            channel_id=channel_id,
            level="category",
            mute_until=None,
            mute_forever=False,
            muted=False,
        )
    mute_forever = bool(row.mute_forever)
    mute_until = row.mute_until
    if mute_until is not None and mute_until.tzinfo is None:
        # SQLite stores naive UTC — re-attach the offset for the comparison.
        mute_until = mute_until.replace(tzinfo=timezone.utc)
    timed_active = mute_until is not None and mute_until > datetime.now(timezone.utc)
    return ChannelNotificationSettingResponse(
        channel_id=channel_id,
        level=row.level,  # type: ignore[arg-type]
        mute_until=mute_until,
        mute_forever=mute_forever,
        muted=mute_forever or timed_active,
    )


def _ensure_channel(db: Session, channel_id: int) -> None:
    """Raise 404 if the channel doesn't exist — keeps the cascade FK honest
    and gives the client a clean error before we touch the settings table."""
    if db.get(Channel, channel_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Channel not found.",
        )


def _load_row(
    db: Session, channel_id: int
) -> Optional[ChannelNotificationSetting]:
    return db.execute(
        select(ChannelNotificationSetting).where(
            ChannelNotificationSetting.user_id == settings.current_user_id,
            ChannelNotificationSetting.channel_id == channel_id,
        )
    ).scalar_one_or_none()


@router.get(
    "/channels/{channel_id}/notification_settings",
    response_model=ChannelNotificationSettingResponse,
    summary="Get notification settings for a channel (current user)",
    description=(
        "Returns the per-channel mute + notification-level overrides for the "
        "signed-in user. Returns the defaults (`level=category`, `muted=false`) "
        "when the user hasn't customized this channel — does NOT create a row."
        "\n\n**Side Effects**: None."
    ),
    response_description="Current settings, defaults when not customized.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Channel not found.", "model": ErrorResponse},
    },
)
def get_channel_notification_settings(
    channel_id: int, db: Session = DbSession
) -> ChannelNotificationSettingResponse:
    _ensure_channel(db, channel_id)
    row = _load_row(db, channel_id)
    return _row_to_response(channel_id, row)


@router.put(
    "/channels/{channel_id}/notification_settings",
    response_model=ChannelNotificationSettingResponse,
    summary="Update notification settings for a channel (current user)",
    description=(
        "Upserts the per-channel notification override for the signed-in user. "
        "Fields are merged: omitted fields keep their current value. Setting "
        "`mute_until=null` AND `mute_forever=false` clears the mute."
        "\n\n**Validation**:\n"
        "- `level` must be one of `category` / `all` / `mentions` / `nothing`.\n"
        "- `mute_until` must be a UTC ISO-8601 timestamp.\n"
        "\n**Side Effects**: creates the row on first customization."
    ),
    response_description="The updated settings row.",
    responses={
        200: {"description": "Updated."},
        404: {"description": "Channel not found.", "model": ErrorResponse},
        422: {"description": "Invalid payload.", "model": ErrorResponse},
    },
)
def put_channel_notification_settings(
    channel_id: int,
    payload: ChannelNotificationSettingUpdate,
    db: Session = DbSession,
) -> ChannelNotificationSettingResponse:
    _ensure_channel(db, channel_id)
    row = _load_row(db, channel_id)
    if row is None:
        row = ChannelNotificationSetting(
            user_id=settings.current_user_id,
            channel_id=channel_id,
        )
        db.add(row)
    # Merge — only touch fields the client included.
    data = payload.model_dump(exclude_unset=True)
    if "level" in data and data["level"] is not None:
        row.level = data["level"]
    if "mute_until" in data:
        mu = data["mute_until"]
        # Require explicit timezone on the wire, then normalize to naive UTC for storage.
        if mu is not None:
            if mu.tzinfo is None or mu.utcoffset() is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="`mute_until` must include timezone (UTC ISO-8601).",
                )
            mu = mu.astimezone(timezone.utc).replace(tzinfo=None)
        row.mute_until = mu
    if "mute_forever" in data and data["mute_forever"] is not None:
        row.mute_forever = 1 if data["mute_forever"] else 0
        if row.mute_forever == 1:
            # "Until I turn it back on" supersedes any pending timed mute.
            row.mute_until = None
    db.commit()
    db.refresh(row)
    return _row_to_response(channel_id, row)


# ── Guild-level notification settings (Mute Server / Notif Settings / Hide Muted)

def _guild_row_to_response(
    server_id: int, row: Optional[GuildNotificationSetting]
) -> GuildNotificationSettingResponse:
    if row is None:
        return GuildNotificationSettingResponse(
            server_id=server_id,
            level="all",
            mute_until=None,
            mute_forever=False,
            muted=False,
            hide_muted_channels=False,
        )
    mute_forever = bool(row.mute_forever)
    mute_until = row.mute_until
    if mute_until is not None and mute_until.tzinfo is None:
        mute_until = mute_until.replace(tzinfo=timezone.utc)
    timed_active = mute_until is not None and mute_until > datetime.now(timezone.utc)
    return GuildNotificationSettingResponse(
        server_id=server_id,
        level=row.level,  # type: ignore[arg-type]
        mute_until=mute_until,
        mute_forever=mute_forever,
        muted=mute_forever or timed_active,
        hide_muted_channels=bool(row.hide_muted_channels),
        suppress_everyone=bool(row.suppress_everyone),
        suppress_roles=bool(row.suppress_roles),
        suppress_highlights=bool(row.suppress_highlights),
        mute_new_events=bool(row.mute_new_events),
        mobile_push=bool(row.mobile_push),
    )


def _ensure_guild(db: Session, server_id: int) -> None:
    if db.get(Server, server_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Guild not found."
        )


def _load_guild_row(
    db: Session, server_id: int
) -> Optional[GuildNotificationSetting]:
    return db.execute(
        select(GuildNotificationSetting).where(
            GuildNotificationSetting.user_id == settings.current_user_id,
            GuildNotificationSetting.server_id == server_id,
        )
    ).scalar_one_or_none()


@router.get(
    "/guilds/{guild_id}/notification_settings",
    response_model=GuildNotificationSettingResponse,
    summary="Get notification settings for a guild (current user)",
    description=(
        "Returns the per-guild mute + notification-level + hide-muted-channels "
        "overrides for the signed-in user. Returns defaults (`level=all`, "
        "`muted=false`, `hide_muted_channels=false`) when not customized — does "
        "NOT create a row.\n\n**Side Effects**: None."
    ),
    response_description="Current settings, defaults when not customized.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
    },
)
def get_guild_notification_settings(
    guild_id: int, db: Session = DbSession
) -> GuildNotificationSettingResponse:
    _ensure_guild(db, guild_id)
    return _guild_row_to_response(guild_id, _load_guild_row(db, guild_id))


@router.put(
    "/guilds/{guild_id}/notification_settings",
    response_model=GuildNotificationSettingResponse,
    summary="Update notification settings for a guild (current user)",
    description=(
        "Upserts the per-guild notification override for the signed-in user. "
        "Fields merge: omitted fields keep their value. `mute_until=null` AND "
        "`mute_forever=false` clears the mute.\n\n**Validation**: `level` ∈ "
        "`all`/`mentions`/`nothing`; `mute_until` is UTC ISO-8601.\n\n"
        "**Side Effects**: creates the row on first customization."
    ),
    response_description="The updated settings row.",
    responses={
        200: {"description": "Updated."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
        422: {"description": "Invalid payload.", "model": ErrorResponse},
    },
)
def put_guild_notification_settings(
    guild_id: int,
    payload: GuildNotificationSettingUpdate,
    db: Session = DbSession,
) -> GuildNotificationSettingResponse:
    _ensure_guild(db, guild_id)
    row = _load_guild_row(db, guild_id)
    if row is None:
        row = GuildNotificationSetting(
            user_id=settings.current_user_id, server_id=guild_id
        )
        db.add(row)
    data = payload.model_dump(exclude_unset=True)
    if "level" in data and data["level"] is not None:
        row.level = data["level"]
    if "mute_until" in data:
        mu = data["mute_until"]
        if mu is not None:
            if mu.tzinfo is None or mu.utcoffset() is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="`mute_until` must include timezone (UTC ISO-8601).",
                )
            mu = mu.astimezone(timezone.utc).replace(tzinfo=None)
        row.mute_until = mu
    if "mute_forever" in data and data["mute_forever"] is not None:
        row.mute_forever = 1 if data["mute_forever"] else 0
        if row.mute_forever == 1:
            row.mute_until = None
    for flag in (
        "hide_muted_channels",
        "suppress_everyone",
        "suppress_roles",
        "suppress_highlights",
        "mute_new_events",
        "mobile_push",
    ):
        if flag in data and data[flag] is not None:
            setattr(row, flag, 1 if data[flag] else 0)
    db.commit()
    db.refresh(row)
    return _guild_row_to_response(guild_id, row)
