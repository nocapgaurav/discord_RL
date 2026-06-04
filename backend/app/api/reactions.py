"""Discord-shaped message-reaction endpoints under ``/api``."""

from __future__ import annotations

from typing import List
from urllib.parse import unquote

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import DbSession
from app.config import settings
from app.models.messages import Message
from app.models.reactions import Reaction
from app.schemas.common import ErrorResponse, MessageResponse

router = APIRouter(tags=["Reactions"])


def _get_message_or_404(db: Session, channel_id: int, message_id: int) -> Message:
    msg = db.get(Message, message_id)
    if msg is None or msg.channel_id != channel_id or msg.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Message not found."
        )
    return msg


@router.put(
    "/channels/{channel_id}/messages/{message_id}/reactions/{emoji}/@me",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="React to a message as @me",
    description=(
        "Adds the given emoji reaction by the current user. The emoji segment "
        "is URL-encoded — `%F0%9F%91%8D` for 👍, or `:custom_emoji_name:42` "
        "where `42` is the ``custom_emojis.emoji_id``."
    ),
    response_description="No content.",
    responses={
        204: {"description": "Reaction added (or already existed)."},
        404: {"description": "Message not found.", "model": ErrorResponse},
    },
)
def add_my_reaction(
    channel_id: int, message_id: int, emoji: str, db: Session = DbSession
) -> None:
    _get_message_or_404(db, channel_id, message_id)
    decoded = unquote(emoji)
    custom_id, unicode = _parse_emoji(decoded)
    existing = db.execute(
        select(Reaction).where(
            Reaction.message_id == message_id,
            Reaction.user_id == settings.current_user_id,
            Reaction.unicode_emoji.is_(unicode) if unicode is None else Reaction.unicode_emoji == unicode,
            Reaction.custom_emoji_id.is_(custom_id) if custom_id is None else Reaction.custom_emoji_id == custom_id,
        )
    ).scalar_one_or_none()
    if existing is not None:
        return
    db.add(
        Reaction(
            message_id=message_id,
            user_id=settings.current_user_id,
            unicode_emoji=unicode,
            custom_emoji_id=custom_id,
        )
    )
    db.commit()


@router.delete(
    "/channels/{channel_id}/messages/{message_id}/reactions/{emoji}/@me",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Remove the current user's reaction",
    description="Removes only the caller's reaction with the given emoji.",
    response_description="No content.",
    responses={
        204: {"description": "Reaction removed."},
        404: {"description": "Message or reaction not found.", "model": ErrorResponse},
    },
)
def remove_my_reaction(
    channel_id: int, message_id: int, emoji: str, db: Session = DbSession
) -> None:
    _get_message_or_404(db, channel_id, message_id)
    decoded = unquote(emoji)
    custom_id, unicode = _parse_emoji(decoded)
    stmt = select(Reaction).where(
        Reaction.message_id == message_id,
        Reaction.user_id == settings.current_user_id,
    )
    if unicode is not None:
        stmt = stmt.where(Reaction.unicode_emoji == unicode)
    if custom_id is not None:
        stmt = stmt.where(Reaction.custom_emoji_id == custom_id)
    reaction = db.execute(stmt).scalar_one_or_none()
    if reaction is None:
        return
    db.delete(reaction)
    db.commit()


@router.get(
    "/channels/{channel_id}/messages/{message_id}/reactions/{emoji}",
    response_model=List[int],
    summary="List user ids that reacted with this emoji",
    description=(
        "Returns the ids of users who reacted with the given emoji. Matches "
        "Discord's spec: ``limit`` 1–100, default 25."
    ),
    response_description="Array of user ids (capped by ``limit``).",
    responses={
        200: {"description": "OK."},
        404: {"description": "Message not found.", "model": ErrorResponse},
    },
)
def list_reactions(
    channel_id: int,
    message_id: int,
    emoji: str,
    db: Session = DbSession,
    limit: int = Query(default=25, ge=1, le=100),
) -> List[int]:
    _get_message_or_404(db, channel_id, message_id)
    decoded = unquote(emoji)
    custom_id, unicode = _parse_emoji(decoded)
    stmt = select(Reaction.user_id).where(Reaction.message_id == message_id)
    if unicode is not None:
        stmt = stmt.where(Reaction.unicode_emoji == unicode)
    if custom_id is not None:
        stmt = stmt.where(Reaction.custom_emoji_id == custom_id)
    stmt = stmt.limit(limit)
    return [int(uid) for uid in db.execute(stmt).scalars().all()]


@router.delete(
    "/channels/{channel_id}/messages/{message_id}/reactions",
    response_model=MessageResponse,
    summary="Clear every reaction on a message",
    description="Removes ALL reactions across all users and emoji.",
    response_description="Acknowledgement.",
    responses={
        200: {"description": "Reactions cleared."},
        404: {"description": "Message not found.", "model": ErrorResponse},
    },
)
def clear_reactions(
    channel_id: int, message_id: int, db: Session = DbSession
) -> MessageResponse:
    _get_message_or_404(db, channel_id, message_id)
    db.query(Reaction).filter(Reaction.message_id == message_id).delete(synchronize_session=False)
    db.commit()
    return MessageResponse(message="reactions cleared")


def _parse_emoji(value: str) -> tuple[int | None, str | None]:
    """Split a URL-encoded emoji segment into (custom_id, unicode)."""

    # Discord uses ``name:id`` for custom emoji. We accept either ``name:id`` or
    # raw unicode.  If the segment looks like ``some_thing:42`` we treat 42 as
    # the custom_emoji_id.
    if ":" in value:
        _name, _, maybe_id = value.partition(":")
        if maybe_id.isdigit():
            return int(maybe_id), None
    return None, value
