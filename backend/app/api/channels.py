"""Discord-shaped channel endpoints under ``/api``."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import DbSession, require_channel_permission, require_guild_permission
from app.config import settings
from app.models.channels import (
    CategoryPermissionOverwrite,
    Channel,
    ChannelPermissionOverwrite,
)
from app.models.notification_settings import ChannelNotificationSetting
from app.models.rbac import Role
from app.models.servers import Server, ServerMember
from app.schemas.channels import (
    ChannelCreate,
    ChannelOverwriteEmbed,
    ChannelReorderRequest,
    ChannelResponse,
    ChannelUpdate,
)
from app.schemas.common import ErrorResponse
from app.services import permission_service

router = APIRouter(tags=["Channels"])


def _get_channel_or_404(db: Session, channel_id: int) -> Channel:
    channel = db.get(Channel, channel_id)
    if channel is None or channel.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Channel not found."
        )
    return channel


def _embed(ow: ChannelPermissionOverwrite) -> ChannelOverwriteEmbed:
    """Convert a stored overwrite row to Discord's compact channel-object shape."""
    if ow.role_id is not None:
        return ChannelOverwriteEmbed(
            id=str(ow.role_id), type=0, allow=ow.allow_bits, deny=ow.deny_bits
        )
    return ChannelOverwriteEmbed(
        id=str(ow.user_id), type=1, allow=ow.allow_bits, deny=ow.deny_bits
    )


def _everyone_role_id(db: Session, server_id: Optional[int]) -> Optional[int]:
    """The guild's default `@everyone` role id (or None for non-guild channels)."""
    if server_id is None:
        return None
    return db.execute(
        select(Role.role_id).where(Role.server_id == server_id, Role.is_default == 1)
    ).scalar_one_or_none()


def _is_private(
    overwrites: List[ChannelPermissionOverwrite],
    everyone_role_id: Optional[int],
    view_mask: int,
) -> bool:
    """A channel is private when `@everyone` is denied `view_channels`."""
    if everyone_role_id is None:
        return False
    for ow in overwrites:
        if ow.role_id == everyone_role_id and (int(ow.deny_bits or "0") & view_mask):
            return True
    return False


def _build_response(db: Session, channel: Channel) -> ChannelResponse:
    """Single channel → response with overwrites + computed privacy attached."""
    rows = list(
        db.execute(
            select(ChannelPermissionOverwrite).where(
                ChannelPermissionOverwrite.channel_id == channel.channel_id
            )
        ).scalars()
    )
    resp = ChannelResponse.model_validate(channel)
    resp.permission_overwrites = [_embed(ow) for ow in rows]
    # A private thread carries its privacy in its `type`, not in overwrites;
    # a private channel carries it in the @everyone VIEW deny. Honor both.
    resp.is_private = channel.type == "private_thread" or _is_private(
        rows,
        _everyone_role_id(db, channel.server_id),
        permission_service.bit_mask(db, "view_channels"),
    )
    return resp


def _build_responses(db: Session, channels: List[Channel]) -> List[ChannelResponse]:
    """Many channels → responses with overwrites + privacy (no N+1)."""
    if not channels:
        return []
    ids = [c.channel_id for c in channels]
    rows_by_channel: dict[int, List[ChannelPermissionOverwrite]] = {cid: [] for cid in ids}
    for ow in db.execute(
        select(ChannelPermissionOverwrite).where(
            ChannelPermissionOverwrite.channel_id.in_(ids)
        )
    ).scalars():
        rows_by_channel.setdefault(ow.channel_id, []).append(ow)
    view_mask = permission_service.bit_mask(db, "view_channels")
    # Cache the @everyone role per server (channel lists are usually one guild).
    everyone_cache: dict[Optional[int], Optional[int]] = {}
    responses: List[ChannelResponse] = []
    for c in channels:
        if c.server_id not in everyone_cache:
            everyone_cache[c.server_id] = _everyone_role_id(db, c.server_id)
        ch_rows = rows_by_channel.get(c.channel_id, [])
        resp = ChannelResponse.model_validate(c)
        resp.permission_overwrites = [_embed(ow) for ow in ch_rows]
        resp.is_private = c.type == "private_thread" or _is_private(
            ch_rows, everyone_cache[c.server_id], view_mask
        )
        responses.append(resp)
    return responses


@router.post(
    "/guilds/{guild_id}/channels",
    response_model=ChannelResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a channel in a guild",
    description=(
        "Creates a new channel (text, voice, announcement, forum, media, stage, "
        "or category) under the given guild."
    ),
    response_description="The newly-created channel.",
    responses={
        201: {"description": "Channel created."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
        422: {"description": "Invalid body.", "model": ErrorResponse},
    },
)
def create_guild_channel(
    guild_id: int,
    payload: ChannelCreate,
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("manage_channels")),
) -> ChannelResponse:
    if db.get(Server, guild_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Guild not found."
        )

    # When the client omits a position, append the channel to the end of its
    # category group (mirrors Discord placing a freshly-created channel last).
    position = payload.position
    if position is None:
        max_pos = db.execute(
            select(func.max(Channel.position)).where(
                Channel.server_id == guild_id,
                Channel.category_id.is_(payload.category_id)
                if payload.category_id is None
                else Channel.category_id == payload.category_id,
                Channel.deleted_at.is_(None),
            )
        ).scalar()
        position = 0 if max_pos is None else max_pos + 1

    channel = Channel(
        server_id=guild_id,
        name=payload.name,
        type=payload.type,
        topic=payload.topic,
        is_nsfw=int(payload.is_nsfw),
        rate_limit_per_user=payload.rate_limit_per_user,
        category_id=payload.category_id,
        position=position,
    )
    db.add(channel)
    db.flush()

    # Seed permission overwrites in the same transaction. The two cases are
    # mutually exclusive — never a union of the two:
    #   • Client supplied overwrites → honor them verbatim (used to create a
    #     private channel: deny VIEW to @everyone + allow per picked
    #     role/member). This takes precedence over category inheritance — a
    #     private channel created under a category keeps its own private
    #     overwrites rather than silently syncing to the (public) category.
    #   • No client overwrites + placed in a category → mirror that category's
    #     overwrites exactly (a synced public channel).
    overwrites = payload.permission_overwrites or []

    if overwrites:
        # Validate every target belongs to the guild — mirrors Discord's 404 on
        # an unknown role/member — with one bulk query per kind (not per item).
        role_ids = {int(ow.id) for ow in overwrites if ow.type == 0}
        member_ids = {int(ow.id) for ow in overwrites if ow.type == 1}
        if role_ids:
            found_roles = set(
                db.execute(
                    select(Role.role_id).where(
                        Role.role_id.in_(role_ids), Role.server_id == guild_id
                    )
                ).scalars()
            )
            missing_roles = role_ids - found_roles
            if missing_roles:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Role(s) {sorted(missing_roles)} not found in this guild.",
                )
        if member_ids:
            found_members = set(
                db.execute(
                    select(ServerMember.user_id).where(
                        ServerMember.server_id == guild_id,
                        ServerMember.user_id.in_(member_ids),
                    )
                ).scalars()
            )
            missing_members = member_ids - found_members
            if missing_members:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Member(s) {sorted(missing_members)} not found in this guild.",
                )
        for ow in overwrites:
            is_role = ow.type == 0
            target_id = int(ow.id)
            db.add(
                ChannelPermissionOverwrite(
                    channel_id=channel.channel_id,
                    role_id=target_id if is_role else None,
                    user_id=None if is_role else target_id,
                    allow_bits=ow.allow,
                    deny_bits=ow.deny,
                )
            )
    elif channel.category_id is not None:
        cat_ows = (
            db.execute(
                select(CategoryPermissionOverwrite).where(
                    CategoryPermissionOverwrite.category_id == channel.category_id
                )
            )
            .scalars()
            .all()
        )
        for cat_ow in cat_ows:
            db.add(
                ChannelPermissionOverwrite(
                    channel_id=channel.channel_id,
                    role_id=cat_ow.role_id,
                    user_id=cat_ow.user_id,
                    allow_bits=cat_ow.allow_bits,
                    deny_bits=cat_ow.deny_bits,
                )
            )

    db.commit()
    db.refresh(channel)

    return _build_response(db, channel)


@router.patch(
    "/guilds/{guild_id}/channels",
    response_model=List[ChannelResponse],
    summary="Reorder a guild's channels",
    description=(
        "**Business Context:** Persists a drag-and-drop reorder of the channel "
        "sidebar. Mirrors Discord's bulk `PATCH /guilds/{id}/channels` — the client "
        "sends every channel whose `position` and/or `category_id` changed in one "
        "request.\n\n"
        "**Side Effects:** Updates `position` (and `category_id` for cross-category "
        "drags) on each listed channel in a single transaction. Channels not listed "
        "are untouched."
    ),
    response_description="The guild's channels after the reorder, ordered by position.",
    responses={
        200: {"description": "Channels reordered."},
        404: {"description": "Guild or a channel not found.", "model": ErrorResponse},
        422: {"description": "Invalid body.", "model": ErrorResponse},
    },
)
def reorder_guild_channels(
    guild_id: int,
    payload: ChannelReorderRequest,
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("manage_channels")),
) -> List[ChannelResponse]:
    if db.get(Server, guild_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Guild not found."
        )
    # Bulk-fetch the referenced channels in one query (avoids an N+1 over the
    # reorder payload), then validate and mutate from the in-memory map.
    ids = [item.channel_id for item in payload.channels]
    channel_map = {
        c.channel_id: c
        for c in db.execute(select(Channel).where(Channel.channel_id.in_(ids))).scalars()
    }
    for item in payload.channels:
        channel = channel_map.get(item.channel_id)
        if channel is None or channel.deleted_at is not None or channel.server_id != guild_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Channel {item.channel_id} not found in this guild.",
            )
        channel.position = item.position
        channel.category_id = item.category_id
    db.commit()
    rows = db.execute(
        select(Channel)
        .where(Channel.server_id == guild_id, Channel.deleted_at.is_(None))
        .order_by(Channel.position, Channel.channel_id)
    ).scalars().all()
    return _build_responses(db, list(rows))


@router.get(
    "/guilds/{guild_id}/channels",
    response_model=List[ChannelResponse],
    summary="List a guild's channels",
    description="Returns every channel under the guild (excluding soft-deleted).",
    response_description="Array of channel objects ordered by position then id.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
    },
)
def list_guild_channels(guild_id: int, db: Session = DbSession) -> List[ChannelResponse]:
    if db.get(Server, guild_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Guild not found."
        )
    rows = db.execute(
        select(Channel)
        .where(Channel.server_id == guild_id, Channel.deleted_at.is_(None))
        .order_by(Channel.position, Channel.channel_id)
    ).scalars().all()
    # Batch-load the current user's mute overrides (one query, no N+1) so the
    # sidebar's "Hide Muted Channels" toggle can filter on `muted`.
    channel_list = list(rows)
    ids = [c.channel_id for c in channel_list]
    muted_ids = _muted_channel_ids(db, ids)
    hidden_ids = _hidden_channel_ids(db, ids)
    responses = _build_responses(db, channel_list)
    for resp in responses:
        resp.muted = resp.channel_id in muted_ids
        resp.hidden = resp.channel_id in hidden_ids
    return responses


def _muted_channel_ids(db: Session, channel_ids: List[int]) -> set[int]:
    """Channel ids the current user has actively muted (forever, or a timed mute
    still in the future) — from channel_notification_settings, one query."""
    if not channel_ids:
        return set()
    now = datetime.now(timezone.utc)
    rows = db.execute(
        select(
            ChannelNotificationSetting.channel_id,
            ChannelNotificationSetting.mute_until,
            ChannelNotificationSetting.mute_forever,
        ).where(
            ChannelNotificationSetting.user_id == settings.current_user_id,
            ChannelNotificationSetting.channel_id.in_(channel_ids),
        )
    ).all()
    muted: set[int] = set()
    for cid, mute_until, mute_forever in rows:
        if mute_forever:
            muted.add(cid)
        elif mute_until is not None:
            mu = mute_until if mute_until.tzinfo else mute_until.replace(tzinfo=timezone.utc)
            if mu > now:
                muted.add(cid)
    return muted


def _hidden_channel_ids(db: Session, channel_ids: List[int]) -> set[int]:
    """Channel ids the current user has opted out of in Browse Channels
    (`channel_notification_settings.hidden = 1`) — one query, no N+1."""
    if not channel_ids:
        return set()
    rows = db.execute(
        select(ChannelNotificationSetting.channel_id).where(
            ChannelNotificationSetting.user_id == settings.current_user_id,
            ChannelNotificationSetting.channel_id.in_(channel_ids),
            ChannelNotificationSetting.hidden == 1,
        )
    ).all()
    return {cid for (cid,) in rows}


@router.get(
    "/channels/{channel_id}",
    response_model=ChannelResponse,
    summary="Get a channel",
    description="Returns one channel by id.",
    response_description="The channel object.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Channel not found.", "model": ErrorResponse},
    },
)
def get_channel(channel_id: int, db: Session = DbSession) -> ChannelResponse:
    return _build_response(db, _get_channel_or_404(db, channel_id))


@router.patch(
    "/channels/{channel_id}",
    response_model=ChannelResponse,
    summary="Modify a channel",
    description="Patch arbitrary channel fields.",
    response_description="The updated channel.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Channel not found.", "model": ErrorResponse},
    },
)
def patch_channel(
    channel_id: int,
    payload: ChannelUpdate,
    db: Session = DbSession,
    _c: Channel = Depends(require_channel_permission("manage_channels")),
) -> ChannelResponse:
    channel = _get_channel_or_404(db, channel_id)
    data = payload.model_dump(exclude_unset=True)
    # Forum default reaction is one-of: setting the unicode emoji clears the
    # custom-emoji id and vice versa. An empty string clears both.
    if "default_reaction_emoji" in data:
        emoji = data["default_reaction_emoji"]
        channel.default_reaction_emoji = emoji or None
        # Setting (or clearing) the unicode emoji always clears the custom one —
        # the two columns are strictly one-of.
        channel.default_reaction_emoji_id = None
        data.pop("default_reaction_emoji", None)
    if "default_reaction_emoji_id" in data:
        emoji_id = data["default_reaction_emoji_id"]
        channel.default_reaction_emoji_id = emoji_id
        channel.default_reaction_emoji = None
        data.pop("default_reaction_emoji_id", None)
    for field, value in data.items():
        if field == "is_nsfw" and value is not None:
            setattr(channel, field, int(value))
        else:
            setattr(channel, field, value)
    db.commit()
    db.refresh(channel)
    return _build_response(db, channel)


@router.delete(
    "/channels/{channel_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Delete a channel",
    description="Soft-deletes the channel (sets ``deleted_at``).",
    response_description="No content.",
    responses={
        204: {"description": "Channel deleted."},
        404: {"description": "Channel not found.", "model": ErrorResponse},
    },
)
def delete_channel(
    channel_id: int,
    db: Session = DbSession,
    _c: Channel = Depends(require_channel_permission("manage_channels")),
) -> None:
    channel = _get_channel_or_404(db, channel_id)
    channel.deleted_at = datetime.utcnow()
    db.commit()
