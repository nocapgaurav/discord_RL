"""Thread endpoints — a thread is a child channel under a text channel."""

from __future__ import annotations

from datetime import datetime
from typing import Dict, List

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import DbSession, require_channel_permission
from app.config import settings
from app.models.channels import Channel
from app.models.messages import Message
from app.models.threads import ThreadMember, ThreadMetadata
from app.models.users import User
from app.schemas.channels import (
    ActiveThreadMessagePreview,
    ActiveThreadResponse,
    ChannelResponse,
    ThreadCreate,
    ThreadSummary,
)
from app.schemas.common import ErrorResponse
from app.services import permission_service

# Discord-canonical thread auto-archive durations (minutes).
_AUTO_ARCHIVE_VALUES = {60, 1440, 4320, 10080}

router = APIRouter(tags=["Threads"])


def _get_channel_or_404(db: Session, channel_id: int) -> Channel:
    channel = db.get(Channel, channel_id)
    if channel is None or channel.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Channel not found."
        )
    return channel


def _summarize_threads(db: Session, threads: List[Channel]) -> List[ThreadSummary]:
    """Build enriched summaries (owner, count, last-active) for thread channels."""
    if not threads:
        return []
    ids = [t.channel_id for t in threads]
    metas: Dict[int, ThreadMetadata] = {
        m.channel_id: m
        for m in db.execute(
            select(ThreadMetadata).where(ThreadMetadata.channel_id.in_(ids))
        ).scalars()
    }
    counts: Dict[int, int] = {
        cid: cnt
        for cid, cnt in db.execute(
            select(Message.channel_id, func.count())
            .where(Message.channel_id.in_(ids), Message.deleted_at.is_(None))
            .group_by(Message.channel_id)
        ).all()
    }
    last_at: Dict[int, datetime] = {
        cid: ts
        for cid, ts in db.execute(
            select(Message.channel_id, func.max(Message.created_at))
            .where(Message.channel_id.in_(ids), Message.deleted_at.is_(None))
            .group_by(Message.channel_id)
        ).all()
    }
    owner_ids = {meta.owner_id for meta in metas.values()}
    owners: Dict[int, User] = (
        {u.user_id: u for u in db.execute(select(User).where(User.user_id.in_(owner_ids))).scalars()}
        if owner_ids
        else {}
    )
    # Which of these threads the current user follows (has a thread_members row).
    following_ids = {
        cid
        for (cid,) in db.execute(
            select(ThreadMember.channel_id).where(
                ThreadMember.channel_id.in_(ids),
                ThreadMember.user_id == settings.current_user_id,
            )
        ).all()
    }
    summaries: List[ThreadSummary] = []
    for t in threads:
        meta = metas.get(t.channel_id)
        owner = owners.get(meta.owner_id) if meta else None
        summaries.append(
            ThreadSummary(
                channel_id=t.channel_id,
                parent_channel_id=t.parent_channel_id,
                server_id=t.server_id,
                name=t.name,
                owner_id=meta.owner_id if meta else 0,
                owner_name=(owner.display_name or owner.username) if owner else "Unknown",
                owner_avatar_url=owner.avatar_url if owner else None,
                message_count=counts.get(t.channel_id, 0),
                last_active_at=last_at.get(t.channel_id) or t.created_at,
                archived=bool(meta.archived) if meta else False,
                following=t.channel_id in following_ids,
                is_private=t.type == "private_thread",
                invitable=bool(meta.invitable) if meta else True,
            )
        )
    return summaries


@router.post(
    "/channels/{channel_id}/threads",
    response_model=ChannelResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a thread",
    description=(
        "**Business Context:** Creates a thread under a text channel. A thread is "
        "itself a channel (`type=public_thread`, `parent_channel_id` set), so thread "
        "messages reuse the normal message endpoints. When `starter_message_id` is "
        "given the thread is anchored to that message (the parent feed renders an "
        "inline thread card).\n\n"
        "**Side Effects:** Inserts a `channels` row, a `thread_metadata` row (owner "
        "= `@me`), and the owner's `thread_members` row."
    ),
    response_description="The newly-created thread channel.",
    responses={
        201: {"description": "Thread created."},
        404: {"description": "Parent channel or starter message not found.", "model": ErrorResponse},
    },
)
def create_thread(
    channel_id: int,
    payload: ThreadCreate,
    db: Session = DbSession,
    _c: Channel = Depends(require_channel_permission("create_public_threads")),
) -> ChannelResponse:
    parent = _get_channel_or_404(db, channel_id)

    # A private thread is invite-only — gate it on the distinct
    # `create_private_threads` permission (owner/admin bypass). The base
    # `create_public_threads` guard above already confirmed thread access here.
    # Reuse the already-loaded `parent` channel so this resolution skips the
    # redundant channel fetch (the catalog cache is warm from the dependency).
    if payload.is_private and parent.server_id is not None:
        perms = permission_service.compute_channel_permissions(
            db,
            parent.server_id,
            channel_id,
            settings.current_user_id,
            channel=parent,
        )
        if not perms & permission_service.bit_mask(db, "create_private_threads"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Missing permission: create_private_threads.",
            )

    auto_archive = payload.auto_archive_duration or parent.default_auto_archive_minutes
    if auto_archive not in _AUTO_ARCHIVE_VALUES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"auto_archive_duration must be one of {sorted(_AUTO_ARCHIVE_VALUES)}.",
        )

    starter_id = payload.starter_message_id
    if starter_id is not None:
        starter = db.get(Message, starter_id)
        if starter is None or starter.channel_id != channel_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Starter message not found in this channel.",
            )
    thread = Channel(
        server_id=parent.server_id,
        parent_channel_id=channel_id,
        name=payload.name,
        type="private_thread" if payload.is_private else "public_thread",
        position=0,
    )
    db.add(thread)
    db.flush()
    # A PUBLIC thread surfaces in the parent feed: when it isn't anchored to an
    # existing message, post a `thread_starter` system message so the parent
    # renders the "started a thread" line + inline card (Discord parity). PRIVATE
    # threads are NOT surfaced in the parent channel, so we never post one.
    if starter_id is None and not payload.is_private:
        system_msg = Message(
            channel_id=channel_id,
            user_id=settings.current_user_id,
            content=None,
            message_type="thread_starter",
        )
        db.add(system_msg)
        db.flush()
        starter_id = system_msg.message_id
    db.add(
        ThreadMetadata(
            channel_id=thread.channel_id,
            owner_id=settings.current_user_id,
            starter_message_id=starter_id,
            auto_archive_duration=auto_archive,
            invitable=int(payload.invitable),
            member_count=1,
        )
    )
    db.add(ThreadMember(channel_id=thread.channel_id, user_id=settings.current_user_id))
    db.commit()
    db.refresh(thread)
    resp = ChannelResponse.model_validate(thread)
    resp.is_private = thread.type == "private_thread"
    return resp


@router.get(
    "/channels/{channel_id}/threads",
    response_model=List[ThreadSummary],
    summary="List threads",
    description=(
        "Returns the threads whose parent is this channel, each enriched with the "
        "owner, live message count, and last-active timestamp so the Threads "
        "popover can render '{owner} • Last active …' rows. Newest first."
    ),
    response_description="Array of enriched thread summaries.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Channel not found.", "model": ErrorResponse},
    },
)
def list_threads(
    channel_id: int,
    db: Session = DbSession,
    limit: int = Query(default=50, ge=1, le=100, description="Max threads to return."),
) -> List[ThreadSummary]:
    _get_channel_or_404(db, channel_id)
    rows = db.execute(
        select(Channel)
        .where(
            Channel.parent_channel_id == channel_id,
            Channel.deleted_at.is_(None),
        )
        .order_by(Channel.channel_id.desc())
        .limit(limit)
    ).scalars().all()
    return _summarize_threads(db, list(rows))


@router.get(
    "/guilds/{guild_id}/threads/active",
    response_model=List[ActiveThreadResponse],
    summary="List a guild's active threads",
    description=(
        "**Business Context:** Powers the *All Active Threads* modal (server-name "
        "dropdown → Active Threads). Returns every non-archived thread across **all** "
        "the guild's channels (text threads and forum posts), each enriched with its "
        "parent-channel name and a latest-message preview ('{author}: {content}') so "
        "the modal can render the row exactly like Discord's. Sorted by last activity, "
        "most recent first.\n\n"
        "**Filtering:** Archived threads and soft-deleted channels are excluded. A "
        "thread with no messages reports `last_message = null` (the modal shows "
        "'No recent messages') and falls back to its creation time for `last_active_at`."
    ),
    response_description="Active threads in the guild, newest activity first.",
    responses={
        200: {"description": "OK (possibly an empty list)."},
    },
)
def list_guild_active_threads(
    guild_id: int,
    db: Session = DbSession,
    limit: int = Query(
        default=100,
        ge=1,
        le=200,
        description="Max threads to return (after sorting by last activity).",
    ),
) -> List[ActiveThreadResponse]:
    # 1. Candidate threads = channels in this guild that have a parent (i.e. are
    #    threads / forum posts) and aren't soft-deleted.
    threads = list(
        db.execute(
            select(Channel).where(
                Channel.server_id == guild_id,
                Channel.parent_channel_id.is_not(None),
                Channel.deleted_at.is_(None),
            )
        ).scalars()
    )
    if not threads:
        return []
    ids = [t.channel_id for t in threads]

    # 2. Metadata → drop archived, capture owners (the trailing-avatar fallback).
    metas: Dict[int, ThreadMetadata] = {
        m.channel_id: m
        for m in db.execute(
            select(ThreadMetadata).where(ThreadMetadata.channel_id.in_(ids))
        ).scalars()
    }
    active = [t for t in threads if not (metas.get(t.channel_id) and metas[t.channel_id].archived)]
    if not active:
        return []
    active_ids = [t.channel_id for t in active]

    # 3. Per-thread message count + latest message id (one grouped query each).
    counts: Dict[int, int] = {
        cid: cnt
        for cid, cnt in db.execute(
            select(Message.channel_id, func.count())
            .where(Message.channel_id.in_(active_ids), Message.deleted_at.is_(None))
            .group_by(Message.channel_id)
        ).all()
    }
    last_ids: Dict[int, int] = {
        cid: mid
        for cid, mid in db.execute(
            select(Message.channel_id, func.max(Message.message_id))
            .where(Message.channel_id.in_(active_ids), Message.deleted_at.is_(None))
            .group_by(Message.channel_id)
        ).all()
    }
    last_msgs: Dict[int, Message] = (
        {
            m.message_id: m
            for m in db.execute(
                select(Message).where(Message.message_id.in_(list(last_ids.values())))
            ).scalars()
        }
        if last_ids
        else {}
    )

    # 4. Parent-channel names.
    parent_ids = {t.parent_channel_id for t in active if t.parent_channel_id is not None}
    parents: Dict[int, Channel] = (
        {
            c.channel_id: c
            for c in db.execute(
                select(Channel).where(Channel.channel_id.in_(parent_ids))
            ).scalars()
        }
        if parent_ids
        else {}
    )

    # 5. Users referenced by previews (owners + latest-message authors).
    user_ids: set[int] = {metas[t.channel_id].owner_id for t in active if metas.get(t.channel_id)}
    user_ids |= {m.user_id for m in last_msgs.values()}
    users: Dict[int, User] = (
        {u.user_id: u for u in db.execute(select(User).where(User.user_id.in_(user_ids))).scalars()}
        if user_ids
        else {}
    )

    out: List[ActiveThreadResponse] = []
    for t in active:
        meta = metas.get(t.channel_id)
        last_mid = last_ids.get(t.channel_id)
        last = last_msgs.get(last_mid) if last_mid is not None else None
        if last is not None:
            author = users.get(last.user_id)
            preview = ActiveThreadMessagePreview(
                author_id=last.user_id,
                author_name=(author.display_name or author.username) if author else "Unknown",
                author_avatar_url=author.avatar_url if author else None,
                content=last.content or "",
            )
            last_active = last.created_at
            icon_user_id = last.user_id
            icon_avatar = author.avatar_url if author else None
        else:
            preview = None
            last_active = t.created_at
            owner = users.get(meta.owner_id) if meta else None
            icon_user_id = meta.owner_id if meta else 0
            icon_avatar = owner.avatar_url if owner else None
        parent = parents.get(t.parent_channel_id) if t.parent_channel_id is not None else None
        out.append(
            ActiveThreadResponse(
                channel_id=t.channel_id,
                name=t.name,
                parent_channel_id=t.parent_channel_id,
                parent_channel_name=parent.name if parent else None,
                last_active_at=last_active,
                message_count=counts.get(t.channel_id, 0),
                last_message=preview,
                icon_user_id=icon_user_id,
                icon_avatar_url=icon_avatar,
            )
        )

    out.sort(key=lambda r: r.last_active_at, reverse=True)
    return out[:limit]


@router.get(
    "/threads/{thread_channel_id}",
    response_model=ThreadSummary,
    summary="Get a thread summary",
    description=(
        "Returns one thread's enriched summary (owner, count, last-active) — used by "
        "the full-page thread view and the right-side thread panel for the "
        "'Started by {owner}' intro header."
    ),
    response_description="The thread summary.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Thread not found.", "model": ErrorResponse},
    },
)
def get_thread(thread_channel_id: int, db: Session = DbSession) -> ThreadSummary:
    channel = _get_channel_or_404(db, thread_channel_id)
    if channel.parent_channel_id is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Channel is not a thread."
        )
    return _summarize_threads(db, [channel])[0]


@router.put(
    "/channels/{thread_channel_id}/thread-members/@me",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Follow a thread / forum post",
    description=(
        "**Business Context:** Adds the current user to the thread's members — "
        "Discord's *Follow* button on a forum post. Mirrors "
        "`PUT /channels/{id}/thread-members/@me`.\n\n"
        "**Side Effects:** Inserts a `thread_members` row if absent; idempotent "
        "(following an already-followed post is a no-op)."
    ),
    response_description="No content.",
    responses={
        204: {"description": "Now following (or already was)."},
        404: {"description": "Thread not found.", "model": ErrorResponse},
    },
)
def follow_thread(thread_channel_id: int, db: Session = DbSession) -> None:
    channel = _get_channel_or_404(db, thread_channel_id)
    if channel.parent_channel_id is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Channel is not a thread."
        )
    existing = db.get(
        ThreadMember, (thread_channel_id, settings.current_user_id)
    )
    if existing is None:
        db.add(
            ThreadMember(
                channel_id=thread_channel_id, user_id=settings.current_user_id
            )
        )
        db.commit()


@router.delete(
    "/channels/{thread_channel_id}/thread-members/@me",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Unfollow a thread / forum post",
    description=(
        "**Business Context:** Removes the current user from the thread's members — "
        "the *Following → Unfollow* toggle. Mirrors "
        "`DELETE /channels/{id}/thread-members/@me`.\n\n"
        "**Side Effects:** Deletes the `thread_members` row if present; idempotent."
    ),
    response_description="No content.",
    responses={
        204: {"description": "No longer following (or never was)."},
        404: {"description": "Thread not found.", "model": ErrorResponse},
    },
)
def unfollow_thread(thread_channel_id: int, db: Session = DbSession) -> None:
    channel = _get_channel_or_404(db, thread_channel_id)
    if channel.parent_channel_id is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Channel is not a thread."
        )
    existing = db.get(
        ThreadMember, (thread_channel_id, settings.current_user_id)
    )
    if existing is not None:
        db.delete(existing)
        db.commit()
