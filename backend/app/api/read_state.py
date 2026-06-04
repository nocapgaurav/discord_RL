"""Read-state (unread + mention badge) endpoints under ``/api``.

Backs Discord's unread system: the red mention pill on a channel / server icon
and the white "unread" channel name. All endpoints operate on the existing
``channel_reads`` table for the current user (single-user, no-auth instance).

- ``GET  /users/@me/read-state`` — every read-state row (the sidebar / DM list /
  server rail read this once and derive all badges from it).
- ``POST /channels/{channel_id}/messages/{message_id}/ack`` — Discord's ack:
  advance the read marker to ``message_id`` and clear the channel's mentions.
- ``DELETE /channels/{channel_id}/messages/ack`` — "Mark As Unread": rewind the
  read marker so a range shows unread again.
- ``POST /guilds/{guild_id}/ack`` — "Mark Server Read": ack every channel in the
  guild to its latest message in one shot.
"""

from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import DbSession
from app.config import settings
from app.models.channels import Channel
from app.models.messages import Message
from app.models.reads import ChannelRead
from app.schemas.common import ErrorResponse, OrmModel
from app.services import read_state_service

router = APIRouter(tags=["ReadState"])


class ReadStateResponse(OrmModel):
    """One ``channel_reads`` row — the user's read marker for a single channel."""

    channel_id: int = Field(
        ...,
        description="Id of the channel this read marker belongs to.",
        examples=[7, 102],
    )
    last_read_message_id: Optional[int] = Field(
        default=None,
        description=(
            "Id of the newest message the user has read in this channel. "
            "Messages with a higher id count as unread; `null` means nothing "
            "has been read yet (the whole channel is unread)."
        ),
        examples=[215, None],
    )
    mention_count: int = Field(
        ...,
        description=(
            "Number of unread messages in this channel that @-mention the user "
            "(direct, role, or @everyone). Drives the red mention pill."
        ),
        examples=[0, 2],
    )


def _ack_response(row: ChannelRead) -> ReadStateResponse:
    return ReadStateResponse(
        channel_id=row.channel_id,
        last_read_message_id=row.last_read_message_id,
        mention_count=row.mention_count or 0,
    )


def _channel_or_404(db: Session, channel_id: int) -> Channel:
    channel = db.get(Channel, channel_id)
    if channel is None or channel.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Channel not found."
        )
    return channel


@router.get(
    "/users/@me/read-state",
    response_model=List[ReadStateResponse],
    summary="List the current user's read-state",
    description=(
        "Returns every per-channel read-state row for the current user, "
        "newest-touched first.\n\n"
        "**Business Context:** The frontend fetches this once and derives every "
        "unread dot and red mention pill (channels, DMs, server rail) from it — "
        "no per-channel request.\n\n"
        "**Side Effects:** None (read-only)."
    ),
    response_description="Array of read-state rows.",
    responses={200: {"description": "OK."}},
)
def list_read_state(db: Session = DbSession) -> List[ReadStateResponse]:
    rows = read_state_service.list_reads(db, settings.current_user_id)
    return [_ack_response(r) for r in rows]


@router.post(
    "/channels/{channel_id}/messages/{message_id}/ack",
    response_model=ReadStateResponse,
    summary="Acknowledge (mark read) a channel up to a message",
    description=(
        "Advances the current user's read marker for ``channel_id`` to "
        "``message_id`` and clears the channel's unread mention count.\n\n"
        "**Business Context:** Fired when the user scrolls to the newest message "
        "in a channel — Discord's ``POST /channels/{id}/messages/{id}/ack``.\n\n"
        "**Side Effects:** Upserts the ``channel_reads`` row. The marker never "
        "moves backwards (acking an older message leaves it in place but still "
        "zeroes the mention count)."
    ),
    response_description="The updated read-state row.",
    responses={
        200: {"description": "Read marker updated."},
        404: {"model": ErrorResponse, "description": "Channel or message not found."},
    },
)
def ack_channel(
    channel_id: int, message_id: int, db: Session = DbSession
) -> ReadStateResponse:
    _channel_or_404(db, channel_id)
    msg = db.get(Message, message_id)
    if msg is None or msg.channel_id != channel_id or msg.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Message not found in this channel.",
        )
    row = read_state_service.ack(db, settings.current_user_id, channel_id, message_id)
    db.commit()
    return _ack_response(row)


@router.delete(
    "/channels/{channel_id}/messages/ack",
    response_model=ReadStateResponse,
    summary="Mark a channel unread from a given message",
    description=(
        "Rewinds the current user's read marker so the channel shows unread "
        "again — Discord's \"Mark As Unread\".\n\n"
        "**Filtering:** ``before_message_id`` (query) is the first message that "
        "should appear unread; the marker is set to the newest real (non-deleted) "
        "message *before* it (``null`` if it's the channel's first message). Omit "
        "the param to reset the channel to fully unread.\n\n"
        "**Side Effects:** Upserts ``channel_reads``; does not change the mention "
        "count (rewinding doesn't re-create mention pings)."
    ),
    response_description="The updated read-state row.",
    responses={
        200: {"description": "Read marker rewound."},
        404: {"model": ErrorResponse, "description": "Channel not found."},
    },
)
def mark_channel_unread(
    channel_id: int,
    db: Session = DbSession,
    before_message_id: Optional[int] = Query(
        default=None,
        ge=1,
        description=(
            "The first message to mark unread. The read marker is set to just "
            "before it. Omit to reset the channel to fully unread."
        ),
    ),
) -> ReadStateResponse:
    _channel_or_404(db, channel_id)
    row = read_state_service.mark_unread(
        db,
        settings.current_user_id,
        channel_id,
        before_message_id=before_message_id,
    )
    db.commit()
    return _ack_response(row)


@router.post(
    "/guilds/{guild_id}/ack",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Mark every channel in a guild read",
    description=(
        "Acks every (non-deleted) channel in ``guild_id`` to its latest message "
        "for the current user — Discord's \"Mark Server Read\".\n\n"
        "**Side Effects:** Upserts a ``channel_reads`` row per guild channel; "
        "clears all of the guild's mention pills."
    ),
    response_description="All guild channels acked.",
    responses={204: {"description": "OK."}},
)
def ack_guild(guild_id: int, db: Session = DbSession) -> None:
    rows = db.execute(
        select(Channel.channel_id, Channel.last_message_id).where(
            Channel.server_id == guild_id,
            Channel.deleted_at.is_(None),
            Channel.parent_channel_id.is_(None),
        )
    ).all()
    channel_ids = [r.channel_id for r in rows]
    last_by_channel = {r.channel_id: r.last_message_id for r in rows}
    read_state_service.ack_guild(
        db, settings.current_user_id, channel_ids, last_by_channel
    )
    db.commit()
