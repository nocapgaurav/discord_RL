"""GET /api/guilds/{guild_id}/messages/search — Discord-style message search.

Mirrors the five filter categories surfaced by Discord's search dropdown
(from / in / has / mentions / "more filters") plus free-text `content`.

The query is built incrementally — each filter adds a WHERE clause and (when
needed) a JOIN. The matched rows go through the existing `serialize_messages`
hydration so the response shape is identical to GET /channels/{id}/messages.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import List, Literal, Optional

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import ColumnElement, Select, and_, exists, func, or_, select
from sqlalchemy.orm import Session

from app.api._serialize import serialize_messages
from app.api.deps import DbSession
from app.config import settings
from app.models.channels import Channel, ChannelMember
from app.models.embeds import MessageEmbed
from app.models.messages import (
    Message,
    MessageAttachment,
    MessageMention,
    MessageReference,
)
from app.models.polls import Poll
from app.models.servers import Server
from app.schemas.common import ErrorResponse
from app.schemas.search import HasFilter, MessageSearchResponse

router = APIRouter(tags=["MessageSearch"])


# Mime-family detection — kept as plain prefix checks against `mime_type`
# (which we store as the raw HTTP Content-Type string). `file` is the
# residual: any attachment whose mime isn't image/video/audio.
_IMAGE_MIME = "image/"
_VIDEO_MIME = "video/"
_AUDIO_MIME = "audio/"


def _has_clause(has: HasFilter):  # type: ignore[no-untyped-def]
    """Build the WHERE/EXISTS clause for a single `has:` value (no apply)."""
    if has == "link":
        # Discord matches http:// or https:// in the message content.
        return or_(
            Message.content.ilike("%http://%"), Message.content.ilike("%https://%")
        )
    if has == "embed":
        return exists().where(MessageEmbed.message_id == Message.message_id)
    if has == "image":
        return exists().where(
            and_(
                MessageAttachment.message_id == Message.message_id,
                MessageAttachment.mime_type.like(_IMAGE_MIME + "%"),
            )
        )
    if has == "video":
        return exists().where(
            and_(
                MessageAttachment.message_id == Message.message_id,
                MessageAttachment.mime_type.like(_VIDEO_MIME + "%"),
            )
        )
    if has == "sound":
        return exists().where(
            and_(
                MessageAttachment.message_id == Message.message_id,
                MessageAttachment.mime_type.like(_AUDIO_MIME + "%"),
            )
        )
    if has == "file":
        # `file` = any attachment whose mime is NOT image/video/audio.
        return exists().where(
            and_(
                MessageAttachment.message_id == Message.message_id,
                or_(
                    MessageAttachment.mime_type.is_(None),
                    and_(
                        MessageAttachment.mime_type.not_like(_IMAGE_MIME + "%"),
                        MessageAttachment.mime_type.not_like(_VIDEO_MIME + "%"),
                        MessageAttachment.mime_type.not_like(_AUDIO_MIME + "%"),
                    ),
                ),
            )
        )
    if has == "sticker":
        # We don't yet have a sticker_id column on messages; Discord's sticker
        # messages in our schema arrive as a single Lottie/PNG attachment with
        # a known mime. Match those — keeps the filter operational while we
        # backfill a proper sticker_id column.
        return exists().where(
            and_(
                MessageAttachment.message_id == Message.message_id,
                or_(
                    MessageAttachment.mime_type == "application/json",
                    MessageAttachment.file_name.ilike("%.json"),
                ),
            )
        )
    if has == "poll":
        # Polls live in their own table keyed on message_id (unique 1:1).
        return exists().where(Poll.message_id == Message.message_id)
    if has == "forward":
        # Forwarded messages carry a MessageReference row with ref_type='forward'.
        return exists().where(
            and_(
                MessageReference.message_id == Message.message_id,
                MessageReference.ref_type == "forward",
            )
        )
    # Unreachable: HasFilter is a closed Literal — Pydantic rejects unknown values
    # with 422 before we get here. This silences mypy on the no-match path.
    raise ValueError(f"unsupported has filter: {has!r}")


def _apply_has(
    stmt: Select[tuple[Message]], has_list: List[HasFilter]
) -> Select[tuple[Message]]:
    """Add the OR-combined WHERE for one or more `has:` values."""
    if not has_list:
        return stmt
    if len(has_list) == 1:
        return stmt.where(_has_clause(has_list[0]))
    return stmt.where(or_(*(_has_clause(h) for h in has_list)))


def _ensure_guild(db: Session, guild_id: int) -> None:
    if db.get(Server, guild_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Guild not found."
        )


@router.get(
    "/guilds/{guild_id}/messages/search",
    response_model=MessageSearchResponse,
    summary="Search messages in a guild",
    description=(
        "Mirrors Discord's `GET /guilds/{guild.id}/messages/search` with the "
        "five filter categories surfaced by the channel-header search dropdown."
        "\n\n**Filters**:\n"
        "- `content` — free-text substring match on `messages.content` (case-insensitive).\n"
        "- `author_id` — `from:` filter.\n"
        "- `mentions` — `mentions:` filter (via `message_mentions` join).\n"
        "- `has` — `has:` filter (`link` / `embed` / `file` / `video` / `image` / `sound` / `sticker`).\n"
        "- `channel_id` — `in:` filter (restricts to one channel).\n"
        "- `before` / `after` / `during` — date range (UTC). `during=2026-05-15` matches the calendar day.\n"
        "- `pinned` — only pinned (`true`) or only non-pinned (`false`).\n"
        "- `author_type` — `user` excludes webhook rows; `bot`/`webhook` reserved.\n"
        "\n**Sorting**: `sort_by=timestamp|relevance` × `sort_order=desc|asc`."
        "\n**Pagination**: `offset` + `limit` (max 100). `total_results` is the "
        "pre-pagination count for the results-pane header."
        "\n\n**Behavior**:\n"
        "- Deleted messages (`deleted_at IS NOT NULL`) are excluded.\n"
        "- Messages from threads (channels with a `parent_channel_id`) are "
        "  excluded unless `channel_id` explicitly names the thread.\n"
        "- Results are always scoped to the guild — cross-guild leakage is "
        "  impossible because the query joins `messages → channels` and filters "
        "  by `channels.server_id = guild_id`."
    ),
    response_description="Paginated message matches plus the pre-pagination total.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
        422: {"description": "Invalid query string.", "model": ErrorResponse},
    },
)
def search_messages(
    guild_id: int,
    content: Optional[str] = Query(
        default=None,
        max_length=200,
        description="Substring match on message content (case-insensitive).",
    ),
    # The next four params are repeatable: `?author_id=1&author_id=2` is two
    # values OR'd together within that filter, mirroring Discord's
    # multi-select "Filters" modal ("Sent by ANY of the selected users").
    author_id: Optional[List[int]] = Query(
        default=None,
        description="`from:` filter — author user id(s). Repeatable; OR'd within.",
    ),
    mentions: Optional[List[int]] = Query(
        default=None,
        description="`mentions:` filter — mentioned user id(s). Repeatable; OR'd within.",
    ),
    has: Optional[
        List[Literal[
            "image", "video", "link", "file", "embed", "sound", "poll", "sticker", "forward"
        ]]
    ] = Query(
        default=None,
        description=(
            "`has:` content-type filter. Repeatable; OR'd within. Allowed values: "
            "image / video / link / file / embed / sound / poll / sticker / forward."
        ),
    ),
    channel_id: Optional[List[int]] = Query(
        default=None,
        description="`in:` filter — channel id(s). Repeatable; OR'd within.",
    ),
    before: Optional[datetime] = Query(
        default=None, description="Match messages strictly before this UTC timestamp."
    ),
    after: Optional[datetime] = Query(
        default=None, description="Match messages strictly after this UTC timestamp."
    ),
    during: Optional[datetime] = Query(
        default=None,
        description=(
            "Match messages within the UTC calendar day of this timestamp. "
            "Mutually exclusive with `before`/`after`."
        ),
    ),
    pinned: Optional[bool] = Query(
        default=None,
        description="True → only pinned. False → only non-pinned. Omit → either.",
    ),
    author_type: Optional[Literal["user", "bot", "webhook"]] = Query(
        default=None,
        description="`user` excludes webhook rows; `bot`/`webhook` reserved.",
    ),
    sort_by: Literal["timestamp", "relevance"] = Query(
        default="timestamp", description="Sort key."
    ),
    sort_order: Literal["asc", "desc"] = Query(
        default="desc", description="Sort direction."
    ),
    offset: int = Query(default=0, ge=0, description="Pagination offset."),
    limit: int = Query(default=25, ge=1, le=100, description="Max matches per page."),
    db: Session = DbSession,
) -> MessageSearchResponse:
    _ensure_guild(db, guild_id)

    if during is not None and (before is not None or after is not None):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Use either `during` OR `before`/`after`, not both.",
        )

    # Build the base SELECT. Always join the channel to scope to the guild and
    # exclude thread channels (parent_channel_id IS NOT NULL) unless `channel_id`
    # explicitly names one.
    stmt: Select[tuple[Message]] = (
        select(Message)
        .join(Channel, Channel.channel_id == Message.channel_id)
        .where(
            Channel.server_id == guild_id,
            Message.deleted_at.is_(None),
        )
    )

    if channel_id:
        # IN (...) so the explicit channel list still includes thread rows if
        # the caller named one. Without an explicit channel list, hide threads.
        stmt = stmt.where(Message.channel_id.in_(channel_id))
    else:
        # Hide thread rows from default-scope searches; they're searched via
        # their own context. Discord does the same.
        stmt = stmt.where(Channel.parent_channel_id.is_(None))

    if content:
        # Substring, case-insensitive. SQLite's LIKE is case-insensitive for
        # ASCII by default; Discord uses substring match too (no stemming).
        stmt = stmt.where(Message.content.ilike(f"%{content}%"))

    if author_id:
        stmt = stmt.where(Message.user_id.in_(author_id))

    if mentions:
        # OR across each mentioned user — match if the message mentions ANY
        # of the supplied user ids.
        stmt = stmt.where(
            exists().where(
                and_(
                    MessageMention.message_id == Message.message_id,
                    MessageMention.kind == "user",
                    MessageMention.ref_id.in_(mentions),
                )
            )
        )

    if has:
        stmt = _apply_has(stmt, has)

    # Date range. Discord's `during` is a calendar-day window in UTC.
    # Normalize all datetime inputs to naive UTC before comparison: aware
    # datetimes are converted via astimezone(utc); naive datetimes are assumed
    # to be UTC (explicitly tagged so the assumption is never implicit).
    if during is not None:
        if during.tzinfo is None:
            during = during.replace(tzinfo=timezone.utc)
        during = during.astimezone(timezone.utc).replace(tzinfo=None)
        day_start = during.replace(hour=0, minute=0, second=0, microsecond=0)
        day_end = day_start + timedelta(days=1)
        stmt = stmt.where(Message.created_at >= day_start, Message.created_at < day_end)
    else:
        if before is not None:
            if before.tzinfo is None:
                before = before.replace(tzinfo=timezone.utc)
            before = before.astimezone(timezone.utc).replace(tzinfo=None)
            stmt = stmt.where(Message.created_at < before)
        if after is not None:
            if after.tzinfo is None:
                after = after.replace(tzinfo=timezone.utc)
            after = after.astimezone(timezone.utc).replace(tzinfo=None)
            stmt = stmt.where(Message.created_at > after)

    if pinned is True:
        stmt = stmt.where(Message.is_pinned == 1)
    elif pinned is False:
        stmt = stmt.where(Message.is_pinned == 0)

    if author_type == "user":
        # In this single-user instance every author is human; future-proof by
        # excluding webhook/application rows when they exist.
        stmt = stmt.where(
            Message.webhook_id.is_(None), Message.application_id.is_(None)
        )
    # `bot` / `webhook` reserved — no-op until those rows can exist.

    # Pre-pagination count. Wrap the filter chain in a SELECT COUNT() so the
    # ORM doesn't try to apply the LIMIT/OFFSET we're about to add.
    count_stmt = select(func.count()).select_from(stmt.subquery())
    total_results = int(db.execute(count_stmt).scalar_one())

    # Ordering. `relevance` is currently a synonym for `timestamp` since we
    # don't have FTS; surface both so the API contract stays stable.
    if sort_by in ("timestamp", "relevance"):
        order_col = (
            Message.created_at.desc()
            if sort_order == "desc"
            else Message.created_at.asc()
        )
        stmt = stmt.order_by(order_col, Message.message_id.desc())

    stmt = stmt.offset(offset).limit(limit)

    rows: List[Message] = list(db.execute(stmt).scalars().all())
    hydrated = serialize_messages(db, rows, settings.current_user_id)

    # Wrap each hit in a single-message context block — matches Discord's
    # `messages: [[msg], ...]` shape so clients can grow into context windows
    # without a breaking change.
    return MessageSearchResponse(
        total_results=total_results,
        messages=[[m] for m in hydrated],
        analytics_id=None,
    )


@router.get(
    "/channels/{channel_id}/messages/search",
    response_model=MessageSearchResponse,
    summary="Search messages in a single channel (DM, group DM, or thread)",
    description=(
        "Channel-scoped variant of the guild search endpoint, intended for DM "
        "and group-DM consumers. Same filter shape minus the `in:` (channel) "
        "filter — the path already names the channel."
        "\n\nThe current user must be a member of the channel "
        "(`channel_members.user_id = current_user_id`). Otherwise the call 404s "
        "to avoid leaking channel existence."
    ),
    response_description="Paginated message matches plus the pre-pagination total.",
    responses={
        200: {"description": "OK."},
        404: {
            "description": "Channel not found or current user not a member.",
            "model": ErrorResponse,
        },
        422: {"description": "Invalid query string.", "model": ErrorResponse},
    },
)
def search_channel_messages(
    channel_id: int,
    content: Optional[str] = Query(
        default=None,
        max_length=200,
        description="Substring match on message content (case-insensitive).",
    ),
    author_id: Optional[List[int]] = Query(
        default=None,
        description="`from:` filter — author user id(s). Repeatable; OR'd within.",
    ),
    mentions: Optional[List[int]] = Query(
        default=None,
        description="`mentions:` filter — mentioned user id(s). Repeatable; OR'd within.",
    ),
    has: Optional[
        List[Literal[
            "image", "video", "link", "file", "embed", "sound", "poll", "sticker", "forward"
        ]]
    ] = Query(
        default=None,
        description=(
            "`has:` content-type filter. Repeatable; OR'd within. Allowed values: "
            "image / video / link / file / embed / sound / poll / sticker / forward."
        ),
    ),
    before: Optional[datetime] = Query(
        default=None, description="Match messages strictly before this UTC timestamp."
    ),
    after: Optional[datetime] = Query(
        default=None, description="Match messages strictly after this UTC timestamp."
    ),
    during: Optional[datetime] = Query(
        default=None,
        description=(
            "Match messages within the UTC calendar day of this timestamp. "
            "Mutually exclusive with `before`/`after`."
        ),
    ),
    pinned: Optional[bool] = Query(
        default=None,
        description="True → only pinned. False → only non-pinned. Omit → either.",
    ),
    author_type: Optional[Literal["user", "bot", "webhook"]] = Query(
        default=None,
        description="`user` excludes webhook rows; `bot`/`webhook` reserved.",
    ),
    sort_by: Literal["timestamp", "relevance"] = Query(
        default="timestamp", description="Sort key."
    ),
    sort_order: Literal["asc", "desc"] = Query(
        default="desc", description="Sort direction."
    ),
    scope: Literal["channel", "all_dms"] = Query(
        default="channel",
        description=(
            "Search breadth. `channel` (default) restricts to the channel named "
            "in the path. `all_dms` widens the search to every DM / group-DM the "
            "current user is a member of (the path channel is used only for the "
            "membership gate) — this backs the \"Search across all my DMs\" "
            "preference. For a non-DM path channel `all_dms` is ignored and the "
            "search stays channel-scoped."
        ),
    ),
    offset: int = Query(default=0, ge=0, description="Pagination offset."),
    limit: int = Query(default=25, ge=1, le=100, description="Max matches per page."),
    db: Session = DbSession,
) -> MessageSearchResponse:
    # Channel must exist + the current user must be a member. We collapse the
    # two failure modes into one 404 so existence isn't leaked across DMs.
    channel = db.get(Channel, channel_id)
    if channel is None or channel.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Channel not found."
        )
    me = settings.current_user_id
    is_member = db.execute(
        select(ChannelMember.channel_id).where(
            ChannelMember.channel_id == channel_id,
            ChannelMember.user_id == me,
        )
    ).first()
    if is_member is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Channel not found."
        )

    # Resolve the channel-scope filter. `all_dms` (only meaningful when the path
    # channel is itself a DM/group-DM) fans out to every DM the user is still in.
    channel_filter: ColumnElement[bool]
    if scope == "all_dms" and channel.type in ("dm", "group_dm"):
        dm_channel_ids = [
            row[0]
            for row in db.execute(
                select(ChannelMember.channel_id)
                .join(Channel, Channel.channel_id == ChannelMember.channel_id)
                .where(
                    ChannelMember.user_id == me,
                    ChannelMember.closed_at.is_(None),
                    Channel.type.in_(("dm", "group_dm")),
                    Channel.deleted_at.is_(None),
                )
            ).all()
        ]
        # Guarantee the path channel is always included even if "closed".
        if channel_id not in dm_channel_ids:
            dm_channel_ids.append(channel_id)
        channel_filter = Message.channel_id.in_(dm_channel_ids)
    else:
        channel_filter = Message.channel_id == channel_id

    if during is not None and (before is not None or after is not None):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Use either `during` OR `before`/`after`, not both.",
        )

    # Same filter chain as the guild endpoint, scoped per `channel_filter`
    # (single channel, or all of the user's DMs when scope=all_dms).
    stmt: Select[tuple[Message]] = (
        select(Message)
        .where(
            channel_filter,
            Message.deleted_at.is_(None),
        )
    )

    if content:
        stmt = stmt.where(Message.content.ilike(f"%{content}%"))

    if author_id:
        stmt = stmt.where(Message.user_id.in_(author_id))

    if mentions:
        stmt = stmt.where(
            exists().where(
                and_(
                    MessageMention.message_id == Message.message_id,
                    MessageMention.kind == "user",
                    MessageMention.ref_id.in_(mentions),
                )
            )
        )

    if has:
        stmt = _apply_has(stmt, has)

    if during is not None:
        if during.tzinfo is None:
            during = during.replace(tzinfo=timezone.utc)
        during = during.astimezone(timezone.utc).replace(tzinfo=None)
        day_start = during.replace(hour=0, minute=0, second=0, microsecond=0)
        day_end = day_start + timedelta(days=1)
        stmt = stmt.where(Message.created_at >= day_start, Message.created_at < day_end)
    else:
        if before is not None:
            if before.tzinfo is None:
                before = before.replace(tzinfo=timezone.utc)
            before = before.astimezone(timezone.utc).replace(tzinfo=None)
            stmt = stmt.where(Message.created_at < before)
        if after is not None:
            if after.tzinfo is None:
                after = after.replace(tzinfo=timezone.utc)
            after = after.astimezone(timezone.utc).replace(tzinfo=None)
            stmt = stmt.where(Message.created_at > after)

    if pinned is True:
        stmt = stmt.where(Message.is_pinned == 1)
    elif pinned is False:
        stmt = stmt.where(Message.is_pinned == 0)

    if author_type == "user":
        stmt = stmt.where(
            Message.webhook_id.is_(None), Message.application_id.is_(None)
        )

    count_stmt = select(func.count()).select_from(stmt.subquery())
    total_results = int(db.execute(count_stmt).scalar_one())

    if sort_by in ("timestamp", "relevance"):
        order_col = (
            Message.created_at.desc()
            if sort_order == "desc"
            else Message.created_at.asc()
        )
        stmt = stmt.order_by(order_col, Message.message_id.desc())

    stmt = stmt.offset(offset).limit(limit)

    rows: List[Message] = list(db.execute(stmt).scalars().all())
    hydrated = serialize_messages(db, rows, settings.current_user_id)

    return MessageSearchResponse(
        total_results=total_results,
        messages=[[m] for m in hydrated],
        analytics_id=None,
    )
