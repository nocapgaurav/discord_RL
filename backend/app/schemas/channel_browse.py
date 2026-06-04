"""Schemas for the Browse Channels (channel-browser) feature.

Backs `GET /api/guilds/{guild_id}/browse-channels` (the grouped channel
directory) and the two opt-in toggles. Mirrors what Discord's channel-browser
surface renders: categories (Uncategorized first), each channel's recent
activity, forum active-post counts, and the current user's per-channel opt-in
and per-category follow state.
"""

from __future__ import annotations

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field

from app.schemas.common import OrmModel


class BrowseChannelRow(OrmModel):
    """One channel as rendered in the channel browser."""

    channel_id: int = Field(
        ..., description="Primary key of the channel.", examples=[42]
    )
    category_id: Optional[int] = Field(
        default=None,
        description="Parent category id, or null when uncategorized.",
        examples=[6, None],
    )
    name: Optional[str] = Field(
        default=None,
        description="Channel name (may carry an emoji prefix, rendered as-is).",
        examples=["welcome", "👍｜welcome"],
    )
    type: str = Field(
        ...,
        description="Channel type discriminator (text, voice, forum, …).",
        examples=["text", "forum", "announcement"],
    )
    position: int = Field(
        ..., description="Sort order within its category (ascending).", examples=[0]
    )
    topic: Optional[str] = Field(
        default=None, description="Channel topic / description.", examples=[None]
    )
    is_private: bool = Field(
        default=False,
        description="True when `@everyone` is denied `view_channels` (lock badge).",
        examples=[False, True],
    )
    last_activity_at: Optional[datetime] = Field(
        default=None,
        description=(
            "Timestamp of the channel's most recent (non-deleted) message, used "
            'for the "Active <x> ago" subtitle. Null when the channel is empty.'
        ),
        examples=["2026-06-03T12:40:00Z", None],
    )
    active_post_count: Optional[int] = Field(
        default=None,
        description=(
            "Number of active (non-archived, non-deleted) threads under a forum / "
            'media channel — the "N Active Posts" label. Null for non-forum types.'
        ),
        examples=[2, None],
    )
    opted_in: bool = Field(
        ...,
        description=(
            "True when the current user has this channel checked (visible in their "
            "sidebar). Default true; false only when the user opted out."
        ),
        examples=[True, False],
    )


class BrowseCategoryGroup(OrmModel):
    """A category header plus its channels in the browser."""

    category_id: Optional[int] = Field(
        default=None,
        description="Category id, or null for the synthetic 'Uncategorized' group.",
        examples=[6, None],
    )
    name: str = Field(
        ...,
        description="Category display name ('Uncategorized' for the null group).",
        examples=["Uncategorized", "Community"],
    )
    position: int = Field(
        ...,
        description="Sort order of the category (the Uncategorized group is first).",
        examples=[0, 1],
    )
    following: bool = Field(
        ...,
        description=(
            "True when the current user follows this category ('Follow Category' "
            "toggle). Always false for the Uncategorized group (no toggle shown)."
        ),
        examples=[False, True],
    )
    channels: List[BrowseChannelRow] = Field(
        default_factory=list,
        description="Channels in this category, ordered by position then id.",
        examples=[
            [
                {
                    "channel_id": 42,
                    "category_id": 6,
                    "name": "welcome",
                    "type": "text",
                    "position": 0,
                    "topic": None,
                    "is_private": False,
                    "last_activity_at": "2026-06-03T12:40:00Z",
                    "active_post_count": None,
                    "opted_in": True,
                }
            ]
        ],
    )


class BrowseChannelsResponse(OrmModel):
    """Full payload for the channel browser: categories with their channels."""

    groups: List[BrowseCategoryGroup] = Field(
        default_factory=list,
        description=(
            "Category groups in render order. The Uncategorized group (channels "
            "with no category) is always first, followed by categories by position."
        ),
        examples=[
            [
                {
                    "category_id": None,
                    "name": "Uncategorized",
                    "position": -1,
                    "following": False,
                    "channels": [],
                },
                {
                    "category_id": 6,
                    "name": "Community",
                    "position": 1,
                    "following": True,
                    "channels": [],
                },
            ]
        ],
    )


class ChannelOptInUpdate(BaseModel):
    """Body for `PUT /api/channels/{channel_id}/opt-in`."""

    opted_in: bool = Field(
        ...,
        description=(
            "Whether the channel should be visible in the user's sidebar. False "
            "hides it (sets the `hidden` override); true restores visibility."
        ),
        examples=[True, False],
    )


class CategoryFollowUpdate(BaseModel):
    """Body for `PUT /api/guilds/{guild_id}/categories/{category_id}/follow`."""

    following: bool = Field(
        ...,
        description=(
            "Whether to follow the category. Following opts the user into every "
            "channel under that category (clears their `hidden` overrides)."
        ),
        examples=[True, False],
    )
