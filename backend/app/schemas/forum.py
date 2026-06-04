"""Pydantic schemas for forum channels.

A "forum post" in this system is a thread (``channels.parent_channel_id`` set,
``channels.type = 'public_thread'``) whose parent is a ``forum`` channel. The
forum-specific extensions on top of a plain thread are:

* applied tag ids (from ``forum_post_tags``)
* OP-message preview (the thread's first message, trimmed for the post card)

This file defines both halves: the tag catalog (``ForumTagResponse`` +
``ForumTagCreate`` + ``ForumTagUpdate``) and the post itself (``ForumPostResponse``
+ ``ForumPostCreate``).
"""

from __future__ import annotations

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field, model_validator

from app.schemas.common import OrmModel
from app.schemas.messages import AttachmentInput

# ── Tags ─────────────────────────────────────────────────────────────────────


class ForumTagCreate(BaseModel):
    """Body for ``POST /api/channels/{forum_id}/tags``."""

    name: str = Field(
        ...,
        min_length=1,
        max_length=20,
        description="Tag label, shown inside the chip. Unique within the forum channel.",
        examples=["Question", "Bug", "Discussion"],
    )
    emoji: Optional[str] = Field(
        default=None,
        max_length=16,
        description=(
            "Unicode emoji literal for the chip's leading icon. Mutually exclusive "
            "with `custom_emoji_id` — set exactly one (or neither for a text-only tag)."
        ),
        examples=["❓", "🐛"],
    )
    custom_emoji_id: Optional[int] = Field(
        default=None,
        ge=1,
        description=(
            "Custom (server) emoji id for the chip's leading icon. Mutually exclusive "
            "with `emoji`."
        ),
    )
    moderated: bool = Field(
        default=False,
        description=(
            "When true, only members with `manage_threads` may apply this tag to a "
            "post. Discord's 'moderator-only tag' switch."
        ),
    )
    position: int = Field(
        default=0,
        ge=0,
        description="Sort order within the forum's tag list (low → first).",
    )

    @model_validator(mode="after")
    def _exactly_one_emoji_kind(self) -> "ForumTagCreate":
        if self.emoji is not None and self.custom_emoji_id is not None:
            raise ValueError("emoji and custom_emoji_id are mutually exclusive.")
        return self


class ForumTagUpdate(BaseModel):
    """Body for ``PATCH /api/channels/{forum_id}/tags/{tag_id}``. All fields optional."""

    name: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=20,
        description="Display name of the forum tag.",
        examples=["Announcements", "help"],
    )
    emoji: Optional[str] = Field(
        default=None,
        max_length=16,
        description="Unicode emoji for the tag. Mutually exclusive with custom_emoji_id.",
        examples=["📢", "❓"],
    )
    custom_emoji_id: Optional[int] = Field(
        default=None,
        ge=1,
        description="Custom (server) emoji id for the tag. Mutually exclusive with emoji.",
        examples=[123, 456],
    )
    moderated: Optional[bool] = Field(
        default=None,
        description="When true, only moderators may apply this tag to a post.",
        examples=[True, False],
    )
    position: Optional[int] = Field(
        default=None,
        ge=0,
        description="Sort order index for the tag (0 = first).",
        examples=[0, 1, 5],
    )

    @model_validator(mode="after")
    def _at_most_one_emoji_kind(self) -> "ForumTagUpdate":
        if self.emoji is not None and self.custom_emoji_id is not None:
            raise ValueError("emoji and custom_emoji_id are mutually exclusive.")
        return self


class ForumTagResponse(OrmModel):
    """A tag row as returned to the client."""

    tag_id: int = Field(..., description="Tag id (unique across all forums).", examples=[1])
    channel_id: int = Field(..., description="Forum channel this tag belongs to.", examples=[8])
    name: str = Field(..., description="Tag label.", examples=["Question"])
    emoji: Optional[str] = Field(default=None, description="Unicode emoji literal.")
    custom_emoji_id: Optional[int] = Field(
        default=None, description="Custom-emoji id, or null."
    )
    moderated: int = Field(
        ..., description="1 when only moderators may apply this tag, else 0."
    )
    position: int = Field(..., description="Sort order within the forum.")


# ── Posts ────────────────────────────────────────────────────────────────────


class ForumPostCreate(BaseModel):
    """Body for ``POST /api/channels/{forum_id}/posts``."""

    name: str = Field(
        ...,
        min_length=1,
        max_length=100,
        description="Post title (used as the underlying thread name).",
        examples=["Has anyone shipped a forum view yet?"],
    )
    content: str = Field(
        default="",
        max_length=4000,
        description=(
            "OP message body. May be empty when the post carries media instead — "
            "Discord requires a post to have either a message or at least one "
            "attachment (enforced by the model validator)."
        ),
        examples=["I'm trying to render a Discord-style forum feed in React…"],
    )
    applied_tag_ids: List[int] = Field(
        default_factory=list,
        max_length=5,
        description=(
            "Tag ids to apply to the new post. Discord caps this at 5 per post; "
            "every id must belong to the forum channel."
        ),
    )
    attachments: List[AttachmentInput] = Field(
        default_factory=list,
        description=(
            "Already-uploaded media (from `POST /api/uploads/images`) to attach to "
            "the OP message — mirrors Discord's 'Add Media' tile in the New Post composer."
        ),
    )

    @model_validator(mode="after")
    def _content_or_attachments(self) -> "ForumPostCreate":
        if not self.content.strip() and not self.attachments:
            raise ValueError(
                "A forum post needs either a message body or at least one attachment."
            )
        return self


class ForumPostResponse(BaseModel):
    """A single forum post (a thread under a forum channel) with derived fields.

    Combines the underlying ``channels`` / ``thread_metadata`` rows plus the OP
    message preview and applied tag ids — everything a post card needs.
    """

    channel_id: int = Field(..., description="Post (thread) channel id.", examples=[42])
    parent_channel_id: int = Field(..., description="Forum channel id.", examples=[8])
    server_id: int = Field(..., description="Guild id.", examples=[1])
    name: str = Field(..., description="Post title.", examples=["Why is X broken?"])
    owner_id: int = Field(..., description="User who created the post.", examples=[1])
    owner_name: str = Field(..., description="Display name of the post creator.", examples=["aryan"])
    owner_avatar_url: Optional[str] = Field(default=None, description="Creator's avatar URL.")
    message_count: int = Field(
        ...,
        description=(
            "Non-deleted message count inside the post (including the OP). The card "
            "renders `message_count - 1` as the reply count."
        ),
        examples=[7],
    )
    last_active_at: datetime = Field(
        ...,
        description=(
            "ISO-8601 UTC timestamp of the most recent post message, or the post's "
            "creation time when no replies exist. UI converts to local TZ."
        ),
    )
    last_message_id: Optional[int] = Field(
        default=None,
        description=(
            "Id of the most recent non-deleted message in the post. The forum view "
            "compares this against the user's `last_read_message_id` read marker to "
            "decide whether to show the 'NEW' pill on the post card. null when the "
            "post has no messages."
        ),
        examples=[106],
    )
    created_at: datetime = Field(..., description="When the post was opened.")
    archived: bool = Field(default=False, description="Whether the post is archived.")
    op_message_id: Optional[int] = Field(
        default=None,
        description=(
            "The OP message id (the first reply, by convention). null when the "
            "starter message was deleted."
        ),
    )
    op_message_preview: Optional[str] = Field(
        default=None,
        description=(
            "Trimmed content of the OP message — first ~160 chars, no markdown "
            "processing. null when the OP has no text body (image-only post)."
        ),
    )
    applied_tag_ids: List[int] = Field(
        default_factory=list,
        description="Forum tag ids attached to this post.",
    )
    following: bool = Field(
        default=False,
        description=(
            "Whether the current user follows this post (has a `thread_members` "
            "row). Drives the Follow/Unfollow toggle in the post context menu."
        ),
        examples=[False],
    )
    pinned: bool = Field(
        default=False,
        description=(
            "Whether the post is pinned in its forum (the `PINNED` channel-flag "
            "bit, 1<<1). Pinned posts sort to the top of the feed and show a pin "
            "badge."
        ),
        examples=[False],
    )
