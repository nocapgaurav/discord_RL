"""Inbox endpoints — the TopBar Inbox popover (Unreads / Mentions).

Discord's Inbox surfaces two message-derived feeds for the signed-in user:

* **Unreads** — every channel that has messages the user hasn't read yet, grouped
  by channel ("source"), excluding muted channels.
* **Mentions** — every message that pings the user (direct ``@user`` mention,
  optionally ``@everyone`` / ``@here`` broadcasts and roles the user holds),
  newest first, grouped by channel, minus the ones the user has dismissed.

Both feeds are computed live from ``channel_reads`` + ``messages`` +
``message_mentions`` — there is no denormalised inbox table. The same
``serialize_messages`` helper that powers the channel feed hydrates the message
previews so the popover renders identical content (markdown, mentions, reactions,
attachments, embeds).

Single-user instance: every route is scoped to ``settings.current_user_id``.
"""

from __future__ import annotations

from datetime import datetime
from typing import Dict, List, Optional, Tuple

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import Field
from sqlalchemy import ColumnElement, exists, func, or_, select
from sqlalchemy.orm import Session

from app.api._serialize import serialize_messages
from app.api.deps import DbSession
from app.config import settings
from app.models.channels import Channel
from app.models.messages import Message, MessageMention
from app.models.notification_settings import ChannelNotificationSetting
from app.models.rbac import UserRole
from app.models.reads import ChannelRead, MentionDismissal
from app.models.servers import Server, ServerCategory
from app.schemas.common import ErrorResponse, OrmModel
from app.schemas.messages import MessageResponse

router = APIRouter(tags=["Inbox"])

# Cap the previews per source so a very active channel can't balloon the payload.
# Discord shows a bounded slice per source in the inbox popover.
_MAX_MESSAGES_PER_SOURCE = 50

# System rows (joins, poll results, pin notices) are not "messages" the inbox
# previews — they have no author content and would render as empty cards.
_SYSTEM_MESSAGE_TYPES = ("user_join", "poll_result", "channel_pinned", "call")


class InboxSource(OrmModel):
    """One collapsible group in the Inbox = one channel ("source").

    Carries the breadcrumb the popover header renders (server icon + name,
    channel name + type), the unread / mention counters for the red badge, the
    current notification level (so the per-source bell menu can preselect the
    right radio), and the hydrated message previews.
    """

    server_id: Optional[int] = Field(
        default=None,
        description="Guild id this channel belongs to; null for DM/group channels.",
        examples=[1],
    )
    server_name: Optional[str] = Field(
        default=None,
        description="Guild name shown as the source subtitle (e.g. \"ASRA AI Labs\").",
        examples=["ASRA AI Labs"],
    )
    server_icon_url: Optional[str] = Field(
        default=None,
        description="Guild icon path (served locally); null falls back to the acronym tile.",
        examples=["/uploads/icons/1.webp", None],
    )
    channel_id: int = Field(
        ..., description="Channel id of this source.", examples=[7]
    )
    channel_name: Optional[str] = Field(
        default=None,
        description="Channel name without the leading glyph (e.g. \"engineering\").",
        examples=["engineering"],
    )
    channel_type: str = Field(
        ...,
        description=(
            "Channel type — drives the title glyph (`text`/`announcement`/`forum`/…). "
            "`announcement` renders a megaphone, everything else a `#`."
        ),
        examples=["text", "announcement"],
    )
    category_name: Optional[str] = Field(
        default=None,
        description="Parent category name, when the channel sits under one.",
        examples=["Engineering"],
    )
    unread_count: int = Field(
        ...,
        ge=0,
        description="Number of unread messages in this source (the red badge value).",
        examples=[1, 3],
    )
    mention_count: int = Field(
        ...,
        ge=0,
        description="Number of unread messages that mention the user.",
        examples=[0, 1],
    )
    notification_level: str = Field(
        ...,
        description=(
            "The user's effective notification level for this channel "
            "(`category` = inherit / `all` / `mentions` / `nothing`). Preselects "
            "the per-source bell-menu radio."
        ),
        examples=["category", "all", "mentions", "nothing"],
    )
    messages: List[MessageResponse] = Field(
        default_factory=list,
        description="Hydrated message previews (same shape as the channel feed).",
        examples=[
            [
                {
                    "message_id": 7,
                    "channel_id": 7,
                    "user_id": 3,
                    "content": "<@1> reviewed the embedding pipeline, LGTM.",
                    "message_type": "default",
                    "mentions_everyone": 0,
                    "created_at": "2026-05-26T10:30:00",
                    "author": {
                        "user_id": 3,
                        "username": "aryan",
                        "display_name": "Aryan",
                        "avatar_url": None,
                        "color": "#9b59b6",
                    },
                    "attachments": [],
                    "reactions": [],
                }
            ]
        ],
    )


def _my_role_ids(db: Session, me: int) -> List[int]:
    """Role ids assigned to the current user across all guilds (for role-mention filtering)."""
    return list(
        db.execute(select(UserRole.role_id).where(UserRole.user_id == me)).scalars().all()
    )


def _latest_message_ids(db: Session, channel_ids: List[int]) -> Dict[int, int]:
    """Map channel_id → id of its newest non-deleted message."""
    if not channel_ids:
        return {}
    rows = db.execute(
        select(Message.channel_id, func.max(Message.message_id))
        .where(Message.channel_id.in_(channel_ids), Message.deleted_at.is_(None))
        .group_by(Message.channel_id)
    ).all()
    return {cid: mid for cid, mid in rows}


def _notification_levels(db: Session, me: int, channel_ids: List[int]) -> Dict[int, str]:
    """Map channel_id → the user's notification-level override (defaults to 'category')."""
    if not channel_ids:
        return {}
    rows = db.execute(
        select(ChannelNotificationSetting.channel_id, ChannelNotificationSetting.level).where(
            ChannelNotificationSetting.user_id == me,
            ChannelNotificationSetting.channel_id.in_(channel_ids),
        )
    ).all()
    return {cid: level for cid, level in rows}


def _muted_channel_ids(db: Session, me: int, channel_ids: List[int]) -> set[int]:
    """Channel ids the user has muted or set to `nothing` — excluded from Unreads."""
    if not channel_ids:
        return set()
    now = datetime.utcnow()
    muted: set[int] = set()
    rows = db.execute(
        select(ChannelNotificationSetting).where(
            ChannelNotificationSetting.user_id == me,
            ChannelNotificationSetting.channel_id.in_(channel_ids),
        )
    ).scalars()
    for row in rows:
        is_muted = bool(row.mute_forever) or (row.mute_until is not None and row.mute_until > now)
        if is_muted or row.level == "nothing":
            muted.add(row.channel_id)
    return muted


def _channel_context(
    db: Session, channel_ids: List[int]
) -> Dict[int, Tuple[Channel, Optional[Server], Optional[str]]]:
    """Map channel_id → (Channel, Server, category_name) for the source headers."""
    if not channel_ids:
        return {}
    rows = db.execute(
        select(Channel, Server, ServerCategory.name)
        .outerjoin(Server, Server.server_id == Channel.server_id)
        .outerjoin(ServerCategory, ServerCategory.category_id == Channel.category_id)
        .where(Channel.channel_id.in_(channel_ids))
    ).all()
    return {ch.channel_id: (ch, srv, cat_name) for ch, srv, cat_name in rows}


def _build_source(
    channel_id: int,
    ctx: Tuple[Channel, Optional[Server], Optional[str]],
    messages: List[MessageResponse],
    unread_count: int,
    mention_count: int,
    level: str,
) -> InboxSource:
    """Assemble an InboxSource from already-serialized message previews. The
    callers serialize the whole feed in ONE `serialize_messages` call and pass
    each source its slice — avoiding an N+1 across sources."""
    ch, srv, cat_name = ctx
    return InboxSource(
        server_id=ch.server_id,
        server_name=srv.name if srv else None,
        server_icon_url=srv.icon_url if srv else None,
        channel_id=channel_id,
        channel_name=ch.name,
        channel_type=ch.type,
        category_name=cat_name,
        unread_count=unread_count,
        mention_count=mention_count,
        notification_level=level,
        messages=messages,
    )


@router.get(
    "/users/@me/inbox/unreads",
    response_model=List[InboxSource],
    summary="List unread sources for the Inbox › Unreads tab",
    description=(
        "Returns every channel the signed-in user has unread messages in, grouped "
        "into one **source** per channel, most-recently-active first.\n\n"
        "**Business context**\n"
        "A channel is unread when its newest non-deleted message id is greater than "
        "the user's `channel_reads.last_read_message_id` (or there is no read "
        "watermark yet). Muted channels (notification level `nothing`, or an active "
        "mute) are excluded — matching Discord's Unreads behaviour.\n\n"
        "**Side effects**: none (read-only)."
    ),
    response_description="Array of unread sources, newest activity first.",
    responses={200: {"description": "OK."}},
)
def list_unreads(db: Session = DbSession) -> List[InboxSource]:
    me = settings.current_user_id
    reads = db.execute(
        select(ChannelRead).where(ChannelRead.user_id == me)
    ).scalars().all()
    if not reads:
        return []

    channel_ids = [r.channel_id for r in reads]
    latest = _latest_message_ids(db, channel_ids)
    muted = _muted_channel_ids(db, me, channel_ids)
    last_read_by_channel = {r.channel_id: r.last_read_message_id for r in reads}
    mention_by_channel = {r.channel_id: r.mention_count for r in reads}

    unread_channel_ids: List[int] = []
    for cid in channel_ids:
        latest_id = latest.get(cid)
        if latest_id is None or cid in muted:
            continue
        last_read = last_read_by_channel.get(cid)
        if last_read is None or latest_id > last_read:
            unread_channel_ids.append(cid)
    if not unread_channel_ids:
        return []

    ctxs = _channel_context(db, unread_channel_ids)
    levels = _notification_levels(db, me, unread_channel_ids)

    # Fetch the newest unread messages per channel, with the watermark + the
    # per-source cap pushed into SQL (LIMIT) so a long-unread channel never
    # loads thousands of rows. One indexed query per unread channel (bounded by
    # the small unread-channel count) feeds a SINGLE serialize_messages call.
    per_channel: Dict[int, List[Message]] = {}
    for cid in unread_channel_ids:
        last_read = last_read_by_channel.get(cid)
        stmt = select(Message).where(
            Message.channel_id == cid,
            Message.deleted_at.is_(None),
            Message.message_type.notin_(_SYSTEM_MESSAGE_TYPES),
        )
        if last_read is not None:
            stmt = stmt.where(Message.message_id > last_read)
        stmt = stmt.order_by(Message.message_id.desc()).limit(_MAX_MESSAGES_PER_SOURCE)
        rows = list(db.execute(stmt).scalars().all())
        if rows:
            per_channel[cid] = list(reversed(rows))  # restore ascending order
    if not per_channel:
        return []

    flat = [m for msgs in per_channel.values() for m in msgs]
    smap = {r.message_id: r for r in serialize_messages(db, flat, me)}

    sources: List[Tuple[int, InboxSource]] = []
    for cid, msgs in per_channel.items():
        ctx = ctxs.get(cid)
        if ctx is None:
            continue
        source = _build_source(
            cid, ctx,
            messages=[smap[m.message_id] for m in msgs],
            unread_count=len(msgs),
            mention_count=mention_by_channel.get(cid, 0),
            level=levels.get(cid, "category"),
        )
        # Sort key: newest message id in the source.
        sources.append((msgs[-1].message_id, source))

    sources.sort(key=lambda pair: pair[0], reverse=True)
    return [s for _, s in sources]


@router.get(
    "/users/@me/inbox/mentions",
    response_model=List[InboxSource],
    summary="List mention sources for the Inbox › Mentions tab",
    description=(
        "Returns every message that mentions the signed-in user, newest first, "
        "grouped into one **source** per channel.\n\n"
        "**Filtering**\n"
        "- `include_everyone` (default `true`) — also include `@everyone` / `@here` "
        "broadcast messages.\n"
        "- `include_roles` (default `true`) — also include messages that mention a "
        "role the user holds.\n"
        "- `server_id` (optional) — when supplied, restrict mentions to channels in "
        "that one guild (the \"Include all servers\" toggle turned off). Omit it to "
        "include every server.\n"
        "Direct `@user` mentions are always included. Messages the user authored, "
        "and mentions the user has dismissed (`mention_dismissals`), are excluded.\n\n"
        "**Side effects**: none (read-only)."
    ),
    response_description="Array of mention sources, newest first.",
    responses={200: {"description": "OK."}},
)
def list_mentions(
    db: Session = DbSession,
    include_everyone: bool = Query(
        default=True,
        description="Include `@everyone` / `@here` broadcast mentions (default true).",
    ),
    include_roles: bool = Query(
        default=True,
        description="Include mentions of roles the user holds (default true).",
    ),
    server_id: Optional[int] = Query(
        default=None,
        description=(
            "Restrict to one guild's channels (the \"Include all servers\" toggle is "
            "off). Omit to include all servers."
        ),
    ),
) -> List[InboxSource]:
    me = settings.current_user_id

    # Mention-kind predicates, correlated to the outer Message via an EXISTS
    # subquery — avoids materialising a (potentially large) id list into a
    # SQLite `IN (...)` bind expansion.
    mm_conds: List[ColumnElement[bool]] = [
        (MessageMention.kind == "user") & (MessageMention.ref_id == me)
    ]
    if include_everyone:
        mm_conds.append(MessageMention.kind.in_(("everyone", "here")))
    if include_roles:
        role_ids = _my_role_ids(db, me)
        if role_ids:
            mm_conds.append((MessageMention.kind == "role") & (MessageMention.ref_id.in_(role_ids)))

    mention_exists = exists().where(
        (MessageMention.message_id == Message.message_id) & or_(*mm_conds)
    )
    # `mentions_everyone` flag is the canonical broadcast marker even when no
    # explicit `everyone` mention row was written.
    mention_clause: ColumnElement[bool] = (
        (mention_exists | (Message.mentions_everyone == 1)) if include_everyone else mention_exists
    )
    not_dismissed = ~exists().where(
        (MentionDismissal.message_id == Message.message_id)
        & (MentionDismissal.user_id == me)
    )

    base_conds: List[ColumnElement[bool]] = [
        mention_clause,
        not_dismissed,
        Message.deleted_at.is_(None),
        Message.user_id != me,
        Message.message_type.notin_(_SYSTEM_MESSAGE_TYPES),
    ]
    if server_id is not None:
        # "Include all servers" turned off — keep only this guild's channels.
        base_conds.append(
            Message.channel_id.in_(
                select(Channel.channel_id).where(Channel.server_id == server_id)
            )
        )

    # Cap each source to the newest `_MAX_MESSAGES_PER_SOURCE` mentions IN THE DB
    # via a window function, so a channel with thousands of broadcasts never
    # materialises every row into Python. `IN (subquery)` keeps it a single SQL
    # statement (no large bind-param list).
    rn = func.row_number().over(
        partition_by=Message.channel_id,
        order_by=(Message.created_at.desc(), Message.message_id.desc()),
    ).label("rn")
    ranked = select(Message.message_id, rn).where(*base_conds).subquery()
    capped_ids = select(ranked.c.message_id).where(ranked.c.rn <= _MAX_MESSAGES_PER_SOURCE)

    msgs = list(
        db.execute(
            select(Message)
            .where(Message.message_id.in_(capped_ids))
            .order_by(Message.created_at.desc(), Message.message_id.desc())
        ).scalars().all()
    )
    if not msgs:
        return []

    # Group by channel, preserving newest-first source order.
    grouped: Dict[int, List[Message]] = {}
    order: List[int] = []
    for m in msgs:
        if m.channel_id not in grouped:
            grouped[m.channel_id] = []
            order.append(m.channel_id)
        grouped[m.channel_id].append(m)

    channel_ids = list(grouped.keys())
    ctxs = _channel_context(db, channel_ids)
    levels = _notification_levels(db, me, channel_ids)

    # ONE serialize_messages call across every mention message (avoids an N+1
    # over sources), then hand each source its slice.
    smap = {r.message_id: r for r in serialize_messages(db, msgs, me)}

    out: List[InboxSource] = []
    for cid in order:
        ctx = ctxs.get(cid)
        if ctx is None:
            continue
        ch_msgs = grouped[cid][:_MAX_MESSAGES_PER_SOURCE]
        out.append(
            _build_source(
                cid, ctx,
                messages=[smap[m.message_id] for m in ch_msgs],
                unread_count=len(ch_msgs),
                mention_count=len(ch_msgs),
                level=levels.get(cid, "category"),
            )
        )
    return out


@router.post(
    "/users/@me/inbox/unreads/read",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Mark every unread source as read",
    description=(
        "Advances the read watermark to the newest message in every channel the "
        "user currently has unread, and zeroes each `mention_count`. Idempotent.\n\n"
        "**Side effects**: upserts `channel_reads` rows."
    ),
    responses={204: {"description": "All sources marked read."}},
)
def mark_all_read(db: Session = DbSession) -> None:
    me = settings.current_user_id
    reads = db.execute(select(ChannelRead).where(ChannelRead.user_id == me)).scalars().all()
    if not reads:
        return
    latest = _latest_message_ids(db, [r.channel_id for r in reads])
    now = datetime.utcnow()
    for r in reads:
        latest_id = latest.get(r.channel_id)
        if latest_id is None:
            continue
        if r.last_read_message_id is None or latest_id > r.last_read_message_id:
            r.last_read_message_id = latest_id
            r.mention_count = 0
            r.updated_at = now
    db.commit()


@router.post(
    "/users/@me/inbox/unreads/{channel_id}/read",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Mark a single source as read",
    description=(
        "Advances the read watermark for one channel to its newest message and "
        "zeroes its `mention_count`. Lazily creates the `channel_reads` row when "
        "absent. Idempotent.\n\n"
        "**Side effects**: upserts one `channel_reads` row."
    ),
    responses={
        204: {"description": "Source marked read."},
        404: {"description": "Channel not found.", "model": ErrorResponse},
    },
)
def mark_source_read(channel_id: int, db: Session = DbSession) -> None:
    me = settings.current_user_id
    if db.get(Channel, channel_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Channel not found.")
    latest_id = _latest_message_ids(db, [channel_id]).get(channel_id)
    row = db.get(ChannelRead, (me, channel_id))
    if row is None:
        row = ChannelRead(user_id=me, channel_id=channel_id)
        db.add(row)
    if latest_id is not None:
        row.last_read_message_id = latest_id
    row.mention_count = 0
    row.updated_at = datetime.utcnow()
    db.commit()


@router.post(
    "/users/@me/inbox/mentions/{message_id}/dismiss",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Dismiss a mention from the Inbox › Mentions tab",
    description=(
        "Permanently removes one message from the user's Mentions inbox (Discord's "
        "\"acknowledge mention\"). Idempotent — a second dismiss is a no-op.\n\n"
        "**Side effects**: inserts a `mention_dismissals` row."
    ),
    responses={
        204: {"description": "Mention dismissed."},
        404: {"description": "Message not found.", "model": ErrorResponse},
    },
)
def dismiss_mention(message_id: int, db: Session = DbSession) -> None:
    me = settings.current_user_id
    if db.get(Message, message_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found.")
    existing = db.get(MentionDismissal, (me, message_id))
    if existing is None:
        db.add(MentionDismissal(user_id=me, message_id=message_id))
        db.commit()
