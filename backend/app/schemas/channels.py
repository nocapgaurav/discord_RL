"""Pydantic schemas for channels."""

from __future__ import annotations

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field

from app.schemas.common import OrmModel

CHANNEL_TYPE_PATTERN = (
    r"^(text|voice|announcement|dm|group_dm|"
    r"public_thread|private_thread|announcement_thread|"
    r"forum|media|stage|category)$"
)


class ChannelOverwriteEmbed(BaseModel):
    """A permission overwrite in Discord's compact channel-object wire shape.

    Mirrors the `permission_overwrites[]` entries Discord sends on the
    create-channel body and echoes on every channel object: `id` is the target
    (a role id or user id, as a string), `type` is `0` for a role / `1` for a
    member, and `allow`/`deny` are decimal-string permission bitfields.

    A **private channel** is just a regular channel carrying one entry that
    denies `VIEW_CHANNEL` (bit 1024) to the guild's default `@everyone` role.
    """

    id: str = Field(
        ...,
        pattern=r"^\d+$",
        description="Target id (role id when `type=0`, user id when `type=1`).",
        examples=["7", "1"],
    )
    type: int = Field(
        ...,
        ge=0,
        le=1,
        description="`0` = role overwrite, `1` = member overwrite.",
        examples=[0, 1],
    )
    allow: str = Field(
        default="0",
        pattern=r"^\d+$",
        description="Allowed-permission bitfield as a decimal string.",
        examples=["1024", "0"],
    )
    deny: str = Field(
        default="0",
        pattern=r"^\d+$",
        description="Denied-permission bitfield as a decimal string.",
        examples=["1024", "0"],
    )


class ChannelCreate(BaseModel):
    """Body for `POST /api/guilds/{guild_id}/channels`."""

    name: str = Field(
        ...,
        min_length=1,
        max_length=100,
        description="Channel name (already slugified by the client for text/forum).",
        examples=["general", "forum-discussion"],
    )
    type: str = Field(
        ...,
        pattern=CHANNEL_TYPE_PATTERN,
        description="Channel discriminator. The UI currently creates `text` and `forum`.",
        examples=["text", "forum"],
    )
    topic: Optional[str] = Field(
        default=None, max_length=4096, description="Channel topic / description."
    )
    is_nsfw: bool = Field(
        default=False, description="Whether the channel is flagged age-restricted."
    )
    rate_limit_per_user: int = Field(
        default=0,
        ge=0,
        le=21600,
        description="Slow-mode cooldown in seconds (0 = disabled).",
    )
    category_id: Optional[int] = Field(
        default=None,
        description="Parent category id, or `null` for an uncategorized channel.",
        examples=[6],
    )
    position: Optional[int] = Field(
        default=None,
        ge=0,
        description=(
            "Sort order within the category. When omitted, the channel is appended "
            "to the end of its category group."
        ),
        examples=[0],
    )
    permission_overwrites: Optional[List[ChannelOverwriteEmbed]] = Field(
        default=None,
        description=(
            "Role/member permission overwrites to seed on the new channel. The "
            "client sends these to create a **private channel** — one entry denying "
            "`VIEW_CHANNEL` (1024) to the `@everyone` role, plus one allow-VIEW "
            "entry per selected role/member."
        ),
    )


class ChannelUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    topic: Optional[str] = Field(
        default=None,
        max_length=4096,
        description="Channel topic, reused as a forum's Post Guidelines (≤4096 chars).",
    )
    is_nsfw: Optional[bool] = None
    rate_limit_per_user: Optional[int] = Field(default=None, ge=0, le=21600)
    default_auto_archive_minutes: Optional[int] = Field(
        default=None,
        description=(
            "Threads-hide-after-inactivity threshold in minutes. Discord-canonical "
            "values: 60, 1440, 4320, 10080."
        ),
    )
    category_id: Optional[int] = None
    position: Optional[int] = None
    # ── Forum-channel display defaults ──────────────────────────────────────
    flags: Optional[int] = Field(
        default=None,
        ge=0,
        description=(
            "Channel flags bitfield. The forum settings UI toggles REQUIRE_TAG "
            "(bit 1<<4 = 16) — 'require members to select tags when posting'."
        ),
        examples=[0, 16],
    )
    default_forum_layout: Optional[int] = Field(
        default=None,
        ge=0,
        le=2,
        description="Forum default layout: 0 = not set, 1 = list, 2 = gallery.",
        examples=[1, 2],
    )
    default_sort_order: Optional[int] = Field(
        default=None,
        ge=0,
        le=1,
        description="Forum default sort: 0 = recent activity, 1 = creation date.",
        examples=[0, 1],
    )
    default_tag_setting: Optional[int] = Field(
        default=None,
        ge=0,
        le=1,
        description="Forum tag matching: 0 = match some (OR), 1 = match all (AND).",
        examples=[0, 1],
    )
    default_thread_rate_limit_per_user: Optional[int] = Field(
        default=None,
        ge=0,
        le=21600,
        description="Per-post-thread message slowmode in seconds (0 = disabled).",
        examples=[0, 30],
    )
    default_reaction_emoji: Optional[str] = Field(
        default=None,
        max_length=64,
        description=(
            "Forum default-reaction unicode emoji. Empty string clears it. "
            "Mutually exclusive with default_reaction_emoji_id."
        ),
        examples=["👍", ""],
    )
    default_reaction_emoji_id: Optional[int] = Field(
        default=None,
        description="Custom-emoji id for the forum default reaction (clears the unicode one).",
        examples=[1234567890],
    )


class ChannelResponse(OrmModel):
    channel_id: int
    server_id: Optional[int] = None
    category_id: Optional[int] = None
    parent_channel_id: Optional[int] = None
    name: Optional[str] = None
    type: str
    position: int
    topic: Optional[str] = None
    is_nsfw: int
    rate_limit_per_user: int
    default_auto_archive_minutes: int = 4320
    flags: int = 0
    default_forum_layout: int = 0
    default_sort_order: Optional[int] = None
    default_tag_setting: int = 0
    default_thread_rate_limit_per_user: int = 0
    default_reaction_emoji: Optional[str] = None
    default_reaction_emoji_id: Optional[int] = None
    last_message_id: Optional[int] = None
    created_at: datetime
    permission_overwrites: List[ChannelOverwriteEmbed] = Field(
        default_factory=list,
        description=(
            "The channel's role/member permission overwrites (Discord-compact "
            "shape). A non-empty entry denying `VIEW_CHANNEL` to `@everyone` marks "
            "the channel private — the client renders the lock-badged icon."
        ),
    )
    is_private: bool = Field(
        default=False,
        description=(
            "Computed convenience flag: `true` when the `@everyone` role is denied "
            "`view_channels` on this channel. Lets the client render the lock-badged "
            "icon without re-deriving it from `permission_overwrites`."
        ),
    )
    muted: bool = Field(
        default=False,
        description=(
            "True when the current user has muted this channel (from "
            "`channel_notification_settings`). Populated by the guild "
            "channel-list endpoint; defaults False everywhere else. Drives the "
            '"Hide Muted Channels" guild setting.'
        ),
        examples=[False, True],
    )
    hidden: bool = Field(
        default=False,
        description=(
            "True when the current user has opted out of this channel in Browse "
            "Channels (unchecked it), so the sidebar hides it. Populated by the "
            "guild channel-list endpoint; defaults False everywhere else."
        ),
        examples=[False, True],
    )


class ChannelReorderItem(BaseModel):
    """A single channel's new placement in a bulk reorder."""

    channel_id: int = Field(
        ..., description="Id of the channel being repositioned.", examples=[12]
    )
    position: int = Field(
        ...,
        ge=0,
        description="New zero-based sort order within its (new) category.",
        examples=[0],
    )
    category_id: Optional[int] = Field(
        default=None,
        description=(
            "Category the channel now belongs to, or `null` to move it to the "
            "uncategorized group. Always sent so cross-category drags persist."
        ),
        examples=[6],
    )


class ChannelReorderRequest(BaseModel):
    """Body for `PATCH /api/guilds/{guild_id}/channels` — Discord-style bulk reorder."""

    channels: List[ChannelReorderItem] = Field(
        ...,
        min_length=1,
        description="Every channel whose position and/or category changed.",
    )


class ThreadCreate(BaseModel):
    """Body for `POST /api/channels/{channel_id}/threads`."""

    name: str = Field(
        ..., min_length=1, max_length=100, description="Thread name.", examples=["bug discussion"]
    )
    starter_message_id: Optional[int] = Field(
        default=None,
        ge=1,
        description="If set, the thread is anchored to this message (renders an inline card).",
    )
    is_private: bool = Field(
        default=False,
        description=(
            "Create a private (invite-only) thread (`type=private_thread`) instead "
            "of a public one. Only invited members and moderators can see it; "
            "requires the `create_private_threads` permission."
        ),
    )
    auto_archive_duration: Optional[int] = Field(
        default=None,
        description=(
            "Minutes of inactivity before the thread auto-archives. One of "
            "`60`, `1440`, `4320`, `10080`. Defaults to the parent channel's "
            "`default_auto_archive_minutes` when omitted."
        ),
        examples=[1440, 4320],
    )
    invitable: bool = Field(
        default=True,
        description=(
            "Private threads only: whether non-moderators with access can add "
            "other members. Ignored for public threads."
        ),
    )


class ChannelOverwriteUpsert(BaseModel):
    """Body for `PUT /api/channels/{channel_id}/permissions/{overwrite_id}`."""

    type: str = Field(
        ...,
        pattern=r"^(role|member)$",
        description="Whether `overwrite_id` is a role id (`role`) or a user id (`member`).",
        examples=["role", "member"],
    )
    allow: str = Field(
        default="0",
        pattern=r"^\d+$",
        description="Allowed-permission bitfield as a decimal string.",
        examples=["3072", "0"],
    )
    deny: str = Field(
        default="0",
        pattern=r"^\d+$",
        description="Denied-permission bitfield as a decimal string.",
        examples=["0", "2048"],
    )


class ChannelOverwriteResponse(OrmModel):
    """A per-channel permission overwrite targeting a role or a member."""

    id: int = Field(..., description="Overwrite row id.", examples=[12])
    channel_id: int = Field(..., description="Channel the overwrite applies to.", examples=[5])
    type: str = Field(..., description="`role` or `member`.", examples=["role"])
    target_id: int = Field(..., description="The role id or user id targeted.", examples=[7])
    role_id: Optional[int] = Field(default=None, description="Role id when `type` is `role`.")
    user_id: Optional[int] = Field(default=None, description="User id when `type` is `member`.")
    allow_bits: str = Field(..., description="Allowed bitfield (decimal string).", examples=["3072"])
    deny_bits: str = Field(..., description="Denied bitfield (decimal string).", examples=["0"])
    allow: List[str] = Field(
        ..., description="Decoded allowed permission keys.", examples=[["send_messages"]]
    )
    deny: List[str] = Field(..., description="Decoded denied permission keys.", examples=[[]])


class CategoryOverwriteResponse(OrmModel):
    """A per-category permission overwrite targeting a role or a member. Mirrors
    `ChannelOverwriteResponse` but keyed by `category_id`."""

    id: int = Field(..., description="Overwrite row id.", examples=[12])
    category_id: int = Field(..., description="Category the overwrite applies to.", examples=[3])
    type: str = Field(..., description="`role` or `member`.", examples=["role"])
    target_id: int = Field(..., description="The role id or user id targeted.", examples=[7])
    role_id: Optional[int] = Field(default=None, description="Role id when `type` is `role`.")
    user_id: Optional[int] = Field(default=None, description="User id when `type` is `member`.")
    allow_bits: str = Field(..., description="Allowed bitfield (decimal string).", examples=["3072"])
    deny_bits: str = Field(..., description="Denied bitfield (decimal string).", examples=["0"])
    allow: List[str] = Field(
        ..., description="Decoded allowed permission keys.", examples=[["send_messages"]]
    )
    deny: List[str] = Field(..., description="Decoded denied permission keys.", examples=[[]])


class ThreadSummary(BaseModel):
    """Enriched thread row for the Threads popover and the thread-view header."""

    channel_id: int = Field(..., description="Thread channel id.", examples=[42])
    parent_channel_id: Optional[int] = Field(default=None, description="Parent text-channel id.")
    server_id: Optional[int] = Field(default=None, description="Guild id.")
    name: Optional[str] = Field(default=None, description="Thread name.", examples=["bug discussion"])
    owner_id: int = Field(..., description="User who started the thread.", examples=[1])
    owner_name: str = Field(..., description="Display name of the thread owner.", examples=["aryan"])
    owner_avatar_url: Optional[str] = Field(default=None, description="Owner avatar URL.")
    message_count: int = Field(..., description="Non-deleted messages in the thread.", examples=[1])
    last_active_at: datetime = Field(
        ..., description="Time of the most recent thread message, or the thread's creation time."
    )
    archived: bool = Field(default=False, description="Whether the thread is archived.")
    following: bool = Field(
        default=False,
        description=(
            "Whether the current user follows this thread/post (has a "
            "`thread_members` row). Drives the forum post's Follow toggle."
        ),
    )
    is_private: bool = Field(
        default=False,
        description="True for a `private_thread` (invite-only) — the client renders the lock icon.",
    )
    invitable: bool = Field(
        default=True,
        description="Private threads: whether non-moderators with access can add others.",
    )


class ActiveThreadMessagePreview(BaseModel):
    """The most recent message in a thread — drives the 'author: content' preview
    line in the guild-wide *All Active Threads* modal."""

    author_id: int = Field(
        ..., description="Id of the user who sent the latest message.", examples=[1]
    )
    author_name: str = Field(
        ...,
        description="Display name (falls back to username) of the latest message's author.",
        examples=["kartikayy"],
    )
    author_avatar_url: Optional[str] = Field(
        default=None,
        description="Avatar URL of the latest message's author.",
        examples=["/uploads/avatars/1.png"],
    )
    content: str = Field(
        ...,
        description=(
            "Latest message body, used as the preview snippet. Empty string when the "
            "message has no text (e.g. an attachment-only message)."
        ),
        examples=["jjij"],
    )


class ActiveThreadResponse(BaseModel):
    """One row in the guild-wide *All Active Threads* modal (server-name dropdown →
    Active Threads). Unlike `ThreadSummary` this carries the parent-channel name and
    the latest-message preview the modal renders, so it is a distinct response shape."""

    channel_id: int = Field(..., description="Thread channel id.", examples=[42])
    name: Optional[str] = Field(
        default=None, description="Thread name.", examples=["ui"]
    )
    parent_channel_id: Optional[int] = Field(
        default=None, description="Id of the channel the thread lives under.", examples=[5]
    )
    parent_channel_name: Optional[str] = Field(
        default=None,
        description="Name of the parent channel (rendered as `#name`).",
        examples=["new"],
    )
    last_active_at: datetime = Field(
        ...,
        description="Time of the most recent thread message, or the thread's creation time when empty.",
        examples=["2026-06-03T14:22:00Z"],
    )
    message_count: int = Field(
        ..., ge=0, description="Non-deleted messages in the thread.", examples=[3, 0]
    )
    last_message: Optional[ActiveThreadMessagePreview] = Field(
        default=None,
        description="Latest message preview, or `null` when the thread has no messages ('No recent messages').",
        examples=[None],
    )
    icon_user_id: int = Field(
        ...,
        description=(
            "User id backing the trailing avatar — the latest message's author, or "
            "the thread owner when the thread has no messages."
        ),
        examples=[1],
    )
    icon_avatar_url: Optional[str] = Field(
        default=None,
        description="Avatar URL for the trailing avatar (matches `icon_user_id`).",
        examples=["/uploads/avatars/1.png"],
    )
