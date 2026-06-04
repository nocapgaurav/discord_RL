"""Pydantic schemas for the guild message search endpoint.

Mirrors Discord's `GET /guilds/{guild_id}/messages/search` response shape:
- `total_results` — pre-pagination row count for the result-pane header.
- `messages` — a list of "context blocks" where each block is a list of one
  or more messages. Discord returns surrounding messages for context; we
  return single-message blocks (no context-window expansion yet).
- `analytics_id` — Discord telemetry token; null here.

The five filter categories surfaced by the search dropdown:
  1. `from`       — author_id
  2. `in`         — channel_id
  3. `has`        — content type (link / embed / file / video / image / sound / sticker)
  4. `mentions`   — user_id (via message_mentions table)
  5. "More"       — date range (before/during/after), pinned, author type, sort
"""

from __future__ import annotations

from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, Field

from app.schemas.messages import MessageResponse

# `has:` chips Discord surfaces in the "Message Contains" dropdown — order
# matches Discord's UI: image, video, link, file, embed, sound, poll, sticker,
# forward (verified via Playwright on the live web client).
HasFilter = Literal[
    "image",
    "video",
    "link",
    "file",
    "embed",
    "sound",
    "poll",
    "sticker",
    "forward",
]
SortBy = Literal["timestamp", "relevance"]
SortOrder = Literal["asc", "desc"]
AuthorType = Literal["user", "bot", "webhook"]


class MessageSearchResponse(BaseModel):
    """Mirrors Discord's search response.

    `messages` is `[[msg, …], …]` — a list of context blocks. We always emit
    single-message blocks until/unless we add context-window expansion.
    """

    total_results: int = Field(
        ...,
        description="Pre-pagination match count. Used by the results-pane header.",
        ge=0,
        examples=[0, 1, 42],
    )
    messages: List[List[MessageResponse]] = Field(
        ...,
        description=(
            "Hydrated messages grouped into context blocks. Each inner list is "
            "the matching message (and optionally surrounding context). We "
            "currently emit one message per block."
        ),
    )
    analytics_id: Optional[str] = Field(
        default=None,
        description="Discord telemetry token; always null in this clone.",
        examples=[None],
    )


# Note: this schema is documentation-only — FastAPI binds individual `Query(...)`
# parameters at the endpoint signature, NOT a Pydantic body. We keep the shape
# in one place so the field descriptions stay consistent with what's emitted
# into OpenAPI.
class MessageSearchQuery(BaseModel):
    """Documentation-only mirror of the search query string."""

    content: Optional[str] = Field(
        default=None,
        description=(
            "Free-text fragment to match against message content (case-"
            "insensitive substring). Empty string omitted."
        ),
        examples=["pizza", "deploy"],
        max_length=200,
    )
    author_id: Optional[int] = Field(
        default=None,
        description="Filter `from:` — only messages authored by this user.",
        examples=[1, 42],
        ge=1,
    )
    mentions: Optional[int] = Field(
        default=None,
        description="Filter `mentions:` — only messages mentioning this user.",
        examples=[1, 42],
        ge=1,
    )
    has: Optional[HasFilter] = Field(
        default=None,
        description=(
            "Filter `has:` — content type. `link`=URL in content, `embed`=has "
            "embed row, `file`=non-media attachment, `video`/`image`/`sound`="
            "attachment matching the mime family, `sticker`=stickerized "
            "single-attachment message."
        ),
        examples=["link", "image", "video"],
    )
    channel_id: Optional[int] = Field(
        default=None,
        description="Filter `in:` — only messages from this channel.",
        examples=[1, 17],
        ge=1,
    )
    before: Optional[datetime] = Field(
        default=None,
        description="Only messages strictly before this UTC ISO-8601 timestamp.",
        examples=[None, "2026-05-01T00:00:00Z"],
    )
    after: Optional[datetime] = Field(
        default=None,
        description="Only messages strictly after this UTC ISO-8601 timestamp.",
        examples=[None, "2026-04-01T00:00:00Z"],
    )
    during: Optional[datetime] = Field(
        default=None,
        description=(
            "Only messages within the calendar day (UTC) of this timestamp. "
            "Use either `during` OR `before`/`after`, not both."
        ),
        examples=[None, "2026-05-15T00:00:00Z"],
    )
    pinned: Optional[bool] = Field(
        default=None,
        description="True → only pinned. False → only non-pinned. Omit → either.",
        examples=[True, False, None],
    )
    author_type: Optional[AuthorType] = Field(
        default=None,
        description=(
            "`user` excludes webhook/system rows; `bot` and `webhook` reserved "
            "for future use (no bots in this single-user instance)."
        ),
        examples=["user"],
    )
    sort_by: SortBy = Field(
        default="timestamp",
        description="`timestamp` (default) or `relevance` (only meaningful with `content`).",
        examples=["timestamp", "relevance"],
    )
    sort_order: SortOrder = Field(
        default="desc",
        description="`desc` (newest first, default) or `asc` (oldest first).",
        examples=["desc", "asc"],
    )
    offset: int = Field(
        default=0,
        ge=0,
        description="Pagination offset (number of matches to skip).",
        examples=[0, 25, 50],
    )
    limit: int = Field(
        default=25,
        ge=1,
        le=100,
        description="Max matches per page. Discord caps at 25; we allow up to 100.",
        examples=[25, 50, 100],
    )
