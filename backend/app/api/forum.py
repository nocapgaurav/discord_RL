"""Forum endpoints — tags catalog + post (thread) listing and creation.

A forum post in this system is a thread (``channels.parent_channel_id`` set,
``channels.type = 'public_thread'``) under a ``forum``-type parent channel.
The OP message is the thread's first message; tags applied to the post live in
``forum_post_tags``.
"""

from __future__ import annotations

from datetime import datetime
from typing import Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import DbSession
from app.config import settings
from app.models.channels import Channel
from app.models.forum import ForumPostTag, ForumTag
from app.models.messages import Message, MessageAttachment
from app.models.threads import ThreadMember, ThreadMetadata
from app.models.users import User
from app.schemas.common import ErrorResponse
from app.schemas.forum import (
    ForumPostCreate,
    ForumPostResponse,
    ForumTagCreate,
    ForumTagResponse,
    ForumTagUpdate,
)
from app.services import permission_service

router = APIRouter(tags=["Forum"])


# Max characters of the OP message body kept in the post-card preview.
_OP_PREVIEW_LIMIT = 160

# Discord's `PINNED` channel-flag bit — set on a forum post that is pinned to
# the top of its forum feed.
CHANNEL_FLAG_PINNED = 1 << 1  # 2


# ── Helpers ──────────────────────────────────────────────────────────────────


def _get_forum_or_404(db: Session, channel_id: int) -> Channel:
    """Fetch a channel and ensure it's a forum-type channel."""
    channel = db.get(Channel, channel_id)
    if channel is None or channel.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Channel not found."
        )
    if channel.type not in ("forum", "media"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Channel is not a forum or media channel.",
        )
    return channel


def _get_tag_or_404(db: Session, forum_id: int, tag_id: int) -> ForumTag:
    tag = db.get(ForumTag, tag_id)
    if tag is None or tag.channel_id != forum_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Tag not found in this forum.",
        )
    return tag


def _build_post_response(
    db: Session,
    post: Channel,
    metas: Dict[int, ThreadMetadata],
    owners: Dict[int, User],
    counts: Dict[int, int],
    last_at: Dict[int, datetime],
    last_msg_ids: Dict[int, int],
    ops: Dict[int, Message],
    applied: Dict[int, List[int]],
    following_ids: set[int],
) -> ForumPostResponse:
    meta = metas.get(post.channel_id)
    owner = owners.get(meta.owner_id) if meta else None
    op = ops.get(post.channel_id)
    op_text: Optional[str] = None
    if op is not None and op.content:
        op_text = op.content[:_OP_PREVIEW_LIMIT]
    return ForumPostResponse(
        channel_id=post.channel_id,
        parent_channel_id=post.parent_channel_id or 0,
        server_id=post.server_id or 0,
        name=post.name or "",
        owner_id=meta.owner_id if meta else 0,
        owner_name=(owner.display_name or owner.username) if owner else "Unknown",
        owner_avatar_url=owner.avatar_url if owner else None,
        message_count=counts.get(post.channel_id, 0),
        last_active_at=last_at.get(post.channel_id) or post.created_at,
        last_message_id=last_msg_ids.get(post.channel_id),
        created_at=post.created_at,
        archived=bool(meta.archived) if meta else False,
        op_message_id=op.message_id if op else None,
        op_message_preview=op_text,
        applied_tag_ids=applied.get(post.channel_id, []),
        following=post.channel_id in following_ids,
        pinned=bool((post.flags or 0) & CHANNEL_FLAG_PINNED),
    )


def _enrich_posts(
    db: Session, posts: List[Channel]
) -> List[ForumPostResponse]:
    """Single-pass enrichment to avoid N+1 (mirrors ``threads._summarize_threads``)."""
    if not posts:
        return []
    ids = [p.channel_id for p in posts]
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
    # Newest message id per post → drives the post card's "NEW" pill (compared
    # against the user's read marker on the frontend).
    last_msg_ids: Dict[int, int] = {
        cid: mid
        for cid, mid in db.execute(
            select(Message.channel_id, func.max(Message.message_id))
            .where(Message.channel_id.in_(ids), Message.deleted_at.is_(None))
            .group_by(Message.channel_id)
        ).all()
    }
    # OP message = the lowest message_id per post channel.
    op_ids_rows = db.execute(
        select(Message.channel_id, func.min(Message.message_id))
        .where(Message.channel_id.in_(ids), Message.deleted_at.is_(None))
        .group_by(Message.channel_id)
    ).all()
    op_msg_ids = [mid for _, mid in op_ids_rows if mid is not None]
    op_messages: Dict[int, Message] = {}
    if op_msg_ids:
        for m in db.execute(
            select(Message).where(Message.message_id.in_(op_msg_ids))
        ).scalars():
            op_messages[m.channel_id] = m
    owner_ids = {meta.owner_id for meta in metas.values()}
    owners: Dict[int, User] = (
        {u.user_id: u for u in db.execute(select(User).where(User.user_id.in_(owner_ids))).scalars()}
        if owner_ids
        else {}
    )
    applied: Dict[int, List[int]] = {cid: [] for cid in ids}
    for cid, tid in db.execute(
        select(ForumPostTag.channel_id, ForumPostTag.tag_id).where(
            ForumPostTag.channel_id.in_(ids)
        )
    ).all():
        applied[cid].append(tid)
    # Which of these posts the current user follows (has a thread_members row) —
    # mirrors threads._summarize_threads so the post card / context menu can
    # render the Follow ↔ Unfollow toggle.
    following_ids = {
        cid
        for (cid,) in db.execute(
            select(ThreadMember.channel_id).where(
                ThreadMember.channel_id.in_(ids),
                ThreadMember.user_id == settings.current_user_id,
            )
        ).all()
    }
    return [
        _build_post_response(
            db, p, metas, owners, counts, last_at, last_msg_ids, op_messages, applied, following_ids
        )
        for p in posts
    ]


# ── Tag endpoints ────────────────────────────────────────────────────────────


@router.get(
    "/channels/{forum_id}/tags",
    response_model=List[ForumTagResponse],
    summary="List forum tags",
    description=(
        "**Business Context:** Returns the tag catalog for a forum channel — the "
        "pickable chips shown in the New-Post composer and on every post card.\n\n"
        "**Sorting:** by `position` ascending, then by `tag_id`.\n\n"
        "**Limits:** Discord caps a forum at 20 tags; this endpoint does not "
        "paginate (a 20-row catalog is always returned in full)."
    ),
    response_description="Array of tags belonging to the forum.",
    responses={
        200: {"description": "OK."},
        400: {"description": "Channel is not a forum.", "model": ErrorResponse},
        404: {"description": "Channel not found.", "model": ErrorResponse},
    },
)
def list_forum_tags(forum_id: int, db: Session = DbSession) -> List[ForumTagResponse]:
    _get_forum_or_404(db, forum_id)
    rows = db.execute(
        select(ForumTag)
        .where(ForumTag.channel_id == forum_id)
        .order_by(ForumTag.position.asc(), ForumTag.tag_id.asc())
    ).scalars().all()
    return [ForumTagResponse.model_validate(t) for t in rows]


@router.post(
    "/channels/{forum_id}/tags",
    response_model=ForumTagResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a forum tag",
    description=(
        "**Business Context:** Adds a tag to the forum's catalog. The forum is "
        "capped at 20 tags total; a 409 is returned when the cap is reached or "
        "when a tag with the same `name` already exists in the forum."
    ),
    response_description="The newly-created tag.",
    responses={
        201: {"description": "Tag created."},
        400: {"description": "Channel is not a forum.", "model": ErrorResponse},
        404: {"description": "Channel not found.", "model": ErrorResponse},
        409: {
            "description": "Tag name conflict or 20-tag cap reached.",
            "model": ErrorResponse,
        },
    },
)
def create_forum_tag(
    forum_id: int, payload: ForumTagCreate, db: Session = DbSession
) -> ForumTagResponse:
    _get_forum_or_404(db, forum_id)
    existing_count = db.execute(
        select(func.count()).where(ForumTag.channel_id == forum_id)
    ).scalar() or 0
    if existing_count >= 20:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Forum already has the maximum of 20 tags.",
        )
    name_clash = db.execute(
        select(ForumTag).where(
            ForumTag.channel_id == forum_id, ForumTag.name == payload.name
        )
    ).scalar_one_or_none()
    if name_clash is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A tag with this name already exists in the forum.",
        )
    tag = ForumTag(
        channel_id=forum_id,
        name=payload.name,
        emoji=payload.emoji,
        custom_emoji_id=payload.custom_emoji_id,
        moderated=1 if payload.moderated else 0,
        position=payload.position,
    )
    db.add(tag)
    db.commit()
    db.refresh(tag)
    return ForumTagResponse.model_validate(tag)


@router.patch(
    "/channels/{forum_id}/tags/{tag_id}",
    response_model=ForumTagResponse,
    summary="Update a forum tag",
    description=(
        "**Business Context:** Mutate the tag's name, emoji, moderated flag, or "
        "position. Only the fields present in the body are written."
    ),
    response_description="The updated tag.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Tag not found in this forum.", "model": ErrorResponse},
        409: {"description": "Name conflict.", "model": ErrorResponse},
    },
)
def update_forum_tag(
    forum_id: int,
    tag_id: int,
    payload: ForumTagUpdate,
    db: Session = DbSession,
) -> ForumTagResponse:
    _get_forum_or_404(db, forum_id)
    tag = _get_tag_or_404(db, forum_id, tag_id)
    if payload.name is not None and payload.name != tag.name:
        clash = db.execute(
            select(ForumTag).where(
                ForumTag.channel_id == forum_id,
                ForumTag.name == payload.name,
                ForumTag.tag_id != tag_id,
            )
        ).scalar_one_or_none()
        if clash is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A tag with this name already exists in the forum.",
            )
        tag.name = payload.name
    # emoji / custom_emoji_id are one-of: setting one clears the other so the
    # ORM row can never hold both (validator only guards a single payload).
    if payload.emoji is not None:
        tag.emoji = payload.emoji
        tag.custom_emoji_id = None
    if payload.custom_emoji_id is not None:
        tag.custom_emoji_id = payload.custom_emoji_id
        tag.emoji = None
    if payload.moderated is not None:
        tag.moderated = 1 if payload.moderated else 0
    if payload.position is not None:
        tag.position = payload.position
    db.commit()
    db.refresh(tag)
    return ForumTagResponse.model_validate(tag)


@router.delete(
    "/channels/{forum_id}/tags/{tag_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Delete a forum tag",
    description=(
        "**Side Effects:** Cascades — the tag is detached from every post that "
        "had it applied (via ``forum_post_tags`` ON DELETE CASCADE)."
    ),
    response_description="No content.",
    responses={
        204: {"description": "Deleted."},
        404: {"description": "Tag not found.", "model": ErrorResponse},
    },
)
def delete_forum_tag(forum_id: int, tag_id: int, db: Session = DbSession) -> None:
    _get_forum_or_404(db, forum_id)
    tag = _get_tag_or_404(db, forum_id, tag_id)
    db.delete(tag)
    db.commit()


# ── Post endpoints ───────────────────────────────────────────────────────────


@router.get(
    "/channels/{forum_id}/posts",
    response_model=List[ForumPostResponse],
    summary="List forum posts",
    description=(
        "**Business Context:** Returns every post (thread) under a forum channel "
        "enriched with the OP message preview, applied tag ids, and reply "
        "metadata — everything a post card needs to render in one round-trip.\n\n"
        "**Sorting:** by `last_active_at` descending (Discord's default). "
        "Archived posts are included; the UI filters them.\n\n"
        "**Limit:** 1–100, default 50."
    ),
    response_description="Array of forum post summaries.",
    responses={
        200: {"description": "OK."},
        400: {"description": "Channel is not a forum.", "model": ErrorResponse},
        404: {"description": "Channel not found.", "model": ErrorResponse},
    },
)
def list_forum_posts(
    forum_id: int,
    db: Session = DbSession,
    limit: int = Query(
        default=50, ge=1, le=100, description="Max posts to return.",
    ),
) -> List[ForumPostResponse]:
    _get_forum_or_404(db, forum_id)
    rows = db.execute(
        select(Channel)
        .where(
            Channel.parent_channel_id == forum_id,
            Channel.deleted_at.is_(None),
        )
        .order_by(Channel.channel_id.desc())
        .limit(limit)
    ).scalars().all()
    posts = _enrich_posts(db, list(rows))
    posts.sort(key=lambda p: p.last_active_at, reverse=True)
    return posts


@router.post(
    "/channels/{forum_id}/posts",
    response_model=ForumPostResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a forum post",
    description=(
        "**Business Context:** Opens a new post in the forum. A post is itself a "
        "thread channel (`type = public_thread`, `parent_channel_id = forum_id`) "
        "with the OP message as its first message. Tags from "
        "`applied_tag_ids` are attached via ``forum_post_tags``.\n\n"
        "**Side Effects:** Inserts a `channels` row, a `thread_metadata` row "
        "(owner = `@me`, starter_message_id = OP), the OP `messages` row, the "
        "owner's `thread_members` row, and any `forum_post_tags` rows."
    ),
    response_description="The newly-created post.",
    responses={
        201: {"description": "Post created."},
        400: {"description": "Channel is not a forum.", "model": ErrorResponse},
        403: {
            "description": "Missing the `create_public_threads` permission for this forum.",
            "model": ErrorResponse,
        },
        404: {"description": "Channel not found.", "model": ErrorResponse},
        422: {
            "description": "Invalid body (e.g. tag ids that don't belong to this forum, too many tags).",
            "model": ErrorResponse,
        },
    },
)
def create_forum_post(
    forum_id: int, payload: ForumPostCreate, db: Session = DbSession
) -> ForumPostResponse:
    forum = _get_forum_or_404(db, forum_id)
    # Opening a forum post starts a public thread — gate on `create_public_threads`
    # (channel-scoped, honoring overwrites; owner/admin bypass). 403 when missing.
    if forum.server_id is not None and not permission_service.has_channel_permission(
        db, forum.server_id, forum_id, settings.current_user_id, "create_public_threads"
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Missing permission: create_public_threads.",
        )
    # Validate tag ids — every supplied id must belong to this forum.
    if payload.applied_tag_ids:
        rows = db.execute(
            select(ForumTag.tag_id).where(
                ForumTag.channel_id == forum_id,
                ForumTag.tag_id.in_(payload.applied_tag_ids),
            )
        ).all()
        valid_ids = {tid for (tid,) in rows}
        invalid = [tid for tid in payload.applied_tag_ids if tid not in valid_ids]
        if invalid:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Tag id(s) {invalid} do not belong to this forum.",
            )
    # 1) Create the post-thread channel row.
    post = Channel(
        server_id=forum.server_id,
        parent_channel_id=forum_id,
        name=payload.name,
        type="public_thread",
        position=0,
    )
    db.add(post)
    db.flush()
    # 2) Create the OP message — the first message in the thread.
    op_message = Message(
        channel_id=post.channel_id,
        user_id=settings.current_user_id,
        content=payload.content,
        message_type="default",
    )
    db.add(op_message)
    db.flush()
    # Attach any uploaded media to the OP message (Discord's "Add Media" tile).
    for att in payload.attachments:
        db.add(
            MessageAttachment(
                message_id=op_message.message_id,
                file_url=att.file_url,
                file_name=att.file_name,
                file_size=att.file_size,
                mime_type=att.mime_type,
                width=att.width,
                height=att.height,
                is_spoiler=1 if att.is_spoiler else 0,
                description=att.description,
            )
        )
    # 3) Thread metadata + the owner's thread membership.
    db.add(
        ThreadMetadata(
            channel_id=post.channel_id,
            owner_id=settings.current_user_id,
            starter_message_id=op_message.message_id,
            member_count=1,
        )
    )
    db.add(
        ThreadMember(channel_id=post.channel_id, user_id=settings.current_user_id)
    )
    # 4) Apply tags.
    for tid in payload.applied_tag_ids:
        db.add(ForumPostTag(channel_id=post.channel_id, tag_id=tid))
    db.commit()
    db.refresh(post)
    return _enrich_posts(db, [post])[0]
