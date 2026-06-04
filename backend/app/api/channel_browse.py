"""Browse Channels (channel-browser) endpoints under ``/api``.

Backs Discord's channel-browser surface: a per-guild directory of channels
grouped by category, each with the current user's opt-in (checkbox) state and
each category with a follow toggle. Single-user instance — the "current user"
is ``settings.current_user_id``.
"""

from __future__ import annotations

from datetime import datetime
from typing import Dict, List, Optional

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.channels import _build_responses, _hidden_channel_ids
from app.api.deps import DbSession
from app.config import settings
from app.models.channels import Channel
from app.models.messages import Message
from app.models.notification_settings import (
    ChannelNotificationSetting,
    UserCategoryFollow,
)
from app.models.servers import Server, ServerCategory
from app.schemas.channel_browse import (
    BrowseCategoryGroup,
    BrowseChannelRow,
    BrowseChannelsResponse,
    CategoryFollowUpdate,
    ChannelOptInUpdate,
)
from app.schemas.common import ErrorResponse

router = APIRouter(tags=["Browse Channels"])

# Forum-style parent channels whose child threads count as "active posts".
_FORUM_PARENT_TYPES = ("forum", "media")
# Thread types that represent forum posts (children of a forum/media channel).
_FORUM_POST_TYPES = ("public_thread", "private_thread", "announcement_thread")


def _followed_category_ids(db: Session, category_ids: List[int]) -> set[int]:
    """Category ids the current user follows (followed=1), one query."""
    if not category_ids:
        return set()
    rows = db.execute(
        select(UserCategoryFollow.category_id).where(
            UserCategoryFollow.user_id == settings.current_user_id,
            UserCategoryFollow.category_id.in_(category_ids),
            UserCategoryFollow.followed == 1,
        )
    ).all()
    return {cid for (cid,) in rows}


def _last_activity(db: Session, channel_ids: List[int]) -> Dict[int, datetime]:
    """Most-recent non-deleted message timestamp per channel (one grouped query)."""
    if not channel_ids:
        return {}
    return {
        cid: ts
        for cid, ts in db.execute(
            select(Message.channel_id, func.max(Message.created_at))
            .where(Message.channel_id.in_(channel_ids), Message.deleted_at.is_(None))
            .group_by(Message.channel_id)
        ).all()
    }


def _active_post_counts(db: Session, forum_ids: List[int]) -> Dict[int, int]:
    """Active (non-archived, non-deleted) thread count per forum/media channel."""
    if not forum_ids:
        return {}
    return {
        pid: cnt
        for pid, cnt in db.execute(
            select(Channel.parent_channel_id, func.count())
            .where(
                Channel.parent_channel_id.in_(forum_ids),
                Channel.type.in_(_FORUM_POST_TYPES),
                Channel.deleted_at.is_(None),
                Channel.archived_at.is_(None),
            )
            .group_by(Channel.parent_channel_id)
        ).all()
    }


@router.get(
    "/guilds/{guild_id}/browse-channels",
    response_model=BrowseChannelsResponse,
    summary="Browse a guild's channels",
    description=(
        "Returns the guild's channels grouped by category for the channel "
        "browser.\n\n"
        "**Grouping:** the synthetic *Uncategorized* group (channels with no "
        "category) is always first, followed by the guild's categories in "
        "position order. Channels within a group are ordered by position then id.\n\n"
        "**Per-channel:** `last_activity_at` is the channel's most recent message "
        "time (for the \"Active <x> ago\" subtitle); `active_post_count` is the "
        "active-thread count for forum/media channels; `opted_in` reflects whether "
        "the current user has the channel checked (visible in their sidebar).\n\n"
        "**Per-category:** `following` reflects the current user's Follow Category "
        "state."
    ),
    response_description="Category groups with their channels.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
    },
)
def browse_guild_channels(
    guild_id: int, db: Session = DbSession
) -> BrowseChannelsResponse:
    if db.get(Server, guild_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Guild not found."
        )

    # Top-level channels only (exclude threads and the legacy 'category' type —
    # categories live in server_categories).
    channels = list(
        db.execute(
            select(Channel)
            .where(
                Channel.server_id == guild_id,
                Channel.deleted_at.is_(None),
                Channel.parent_channel_id.is_(None),
                Channel.type != "category",
            )
            .order_by(Channel.position, Channel.channel_id)
        ).scalars()
    )
    categories = list(
        db.execute(
            select(ServerCategory)
            .where(ServerCategory.server_id == guild_id)
            .order_by(ServerCategory.position, ServerCategory.category_id)
        ).scalars()
    )

    channel_ids = [c.channel_id for c in channels]
    forum_ids = [c.channel_id for c in channels if c.type in _FORUM_PARENT_TYPES]

    # Reuse the canonical privacy computation (overwrites → is_private), then
    # the batch overlays for activity, forum counts, opt-in, and follows.
    privacy = {r.channel_id: r.is_private for r in _build_responses(db, channels)}
    last_at = _last_activity(db, channel_ids)
    post_counts = _active_post_counts(db, forum_ids)
    hidden_ids = _hidden_channel_ids(db, channel_ids)
    cat_ids = [c.category_id for c in categories]
    followed_ids = _followed_category_ids(db, cat_ids)

    def _row(c: Channel) -> BrowseChannelRow:
        return BrowseChannelRow(
            channel_id=c.channel_id,
            category_id=c.category_id,
            name=c.name,
            type=c.type,
            position=c.position,
            topic=c.topic,
            is_private=privacy.get(c.channel_id, False),
            last_activity_at=last_at.get(c.channel_id),
            active_post_count=(
                post_counts.get(c.channel_id, 0)
                if c.type in _FORUM_PARENT_TYPES
                else None
            ),
            opted_in=c.channel_id not in hidden_ids,
        )

    # Bucket channels by category id (None = Uncategorized).
    by_category: Dict[Optional[int], List[BrowseChannelRow]] = {}
    for c in channels:
        by_category.setdefault(c.category_id, []).append(_row(c))

    groups: List[BrowseCategoryGroup] = []
    # Uncategorized first (only when it has channels — matches Discord).
    if by_category.get(None):
        groups.append(
            BrowseCategoryGroup(
                category_id=None,
                name="Uncategorized",
                position=-1,
                following=False,
                channels=by_category[None],
            )
        )
    for cat in categories:
        groups.append(
            BrowseCategoryGroup(
                category_id=cat.category_id,
                name=cat.name,
                position=cat.position,
                following=cat.category_id in followed_ids,
                channels=by_category.get(cat.category_id, []),
            )
        )

    return BrowseChannelsResponse(groups=groups)


def _set_channel_hidden(db: Session, channel_id: int, hidden: bool) -> None:
    """Upsert the current user's hidden override for a channel."""
    row = db.execute(
        select(ChannelNotificationSetting).where(
            ChannelNotificationSetting.user_id == settings.current_user_id,
            ChannelNotificationSetting.channel_id == channel_id,
        )
    ).scalar_one_or_none()
    if row is None:
        # Only materialize a row when opting out; opting in with no row is a no-op.
        if hidden:
            db.add(
                ChannelNotificationSetting(
                    user_id=settings.current_user_id,
                    channel_id=channel_id,
                    hidden=1,
                )
            )
    else:
        row.hidden = 1 if hidden else 0


@router.put(
    "/channels/{channel_id}/opt-in",
    response_model=ChannelOptInUpdate,
    summary="Toggle a channel's opt-in (browse checkbox)",
    description=(
        "Sets whether the channel is visible in the current user's sidebar. "
        "`opted_in=false` hides it (sets the `hidden` override); `true` restores "
        "visibility. Mirrors checking/unchecking the channel in Browse Channels."
    ),
    response_description="The applied opt-in state.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Channel not found.", "model": ErrorResponse},
    },
)
def set_channel_opt_in(
    channel_id: int, payload: ChannelOptInUpdate, db: Session = DbSession
) -> ChannelOptInUpdate:
    channel = db.get(Channel, channel_id)
    if channel is None or channel.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Channel not found."
        )
    _set_channel_hidden(db, channel_id, hidden=not payload.opted_in)
    db.commit()
    return ChannelOptInUpdate(opted_in=payload.opted_in)


@router.put(
    "/guilds/{guild_id}/categories/{category_id}/follow",
    response_model=CategoryFollowUpdate,
    summary="Toggle following a category",
    description=(
        "Sets the current user's Follow Category state. Following the category "
        "opts the user into every channel under it (clears their `hidden` "
        "overrides for those channels); unfollowing leaves channel opt-ins as-is."
    ),
    response_description="The applied follow state.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Category not found.", "model": ErrorResponse},
    },
)
def set_category_follow(
    guild_id: int,
    category_id: int,
    payload: CategoryFollowUpdate,
    db: Session = DbSession,
) -> CategoryFollowUpdate:
    cat = db.get(ServerCategory, category_id)
    if cat is None or cat.server_id != guild_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Category not found."
        )

    row = db.execute(
        select(UserCategoryFollow).where(
            UserCategoryFollow.user_id == settings.current_user_id,
            UserCategoryFollow.category_id == category_id,
        )
    ).scalar_one_or_none()
    if row is None:
        if payload.following:
            db.add(
                UserCategoryFollow(
                    user_id=settings.current_user_id,
                    category_id=category_id,
                    followed=1,
                )
            )
    else:
        row.followed = 1 if payload.following else 0

    # Following a category is additive: un-hide every channel under it. Only
    # existing override rows need clearing — absent rows already default to
    # visible — so a single batched SELECT + in-place update suffices (no N+1).
    if payload.following:
        child_ids = [
            cid
            for (cid,) in db.execute(
                select(Channel.channel_id).where(
                    Channel.category_id == category_id,
                    Channel.deleted_at.is_(None),
                )
            ).all()
        ]
        if child_ids:
            for cns in db.execute(
                select(ChannelNotificationSetting).where(
                    ChannelNotificationSetting.user_id == settings.current_user_id,
                    ChannelNotificationSetting.channel_id.in_(child_ids),
                )
            ).scalars():
                cns.hidden = 0

    db.commit()
    return CategoryFollowUpdate(following=payload.following)
