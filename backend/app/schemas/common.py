"""Common Pydantic schemas reused across every API surface."""

from __future__ import annotations

from datetime import datetime
from typing import Annotated, Optional

from pydantic import BaseModel, ConfigDict, Field


class ErrorResponse(BaseModel):
    """Uniform error envelope returned by every non-2xx response.

    Mirrors Discord's REST error shape closely enough to be familiar to clients
    while keeping the fields trivial (no nested per-field error dicts yet).
    """

    code: int = Field(
        ...,
        description="Stable machine-readable error code (mirrors HTTP status by default).",
        examples=[404, 409, 422],
    )
    message: str = Field(
        ...,
        description="Human-readable explanation of what went wrong.",
        examples=["Guild not found.", "User is blocked.", "Duplicate friend request."],
    )


class OrmModel(BaseModel):
    """Pydantic base that reads from SQLAlchemy attributes."""

    model_config = ConfigDict(from_attributes=True)


Snowflake = Annotated[
    int,
    Field(
        description="Integer primary key (rl_discord uses INT AUTO_INCREMENT, not Discord snowflakes).",
        examples=[1, 42, 1024],
    ),
]


class PaginatedQuery(BaseModel):
    """Discord-style cursor pagination query for message-style listings."""

    before: Optional[int] = Field(
        default=None,
        description="Return entities with id strictly less than this value (newer-than cursor).",
        examples=[None, 1000],
    )
    after: Optional[int] = Field(
        default=None,
        description="Return entities with id strictly greater than this value (older-than cursor).",
        examples=[None, 500],
    )
    around: Optional[int] = Field(
        default=None,
        description="Return entities centered around this id (half before, half after).",
        examples=[None, 750],
    )
    limit: int = Field(
        default=50,
        ge=1,
        le=100,
        description="Number of entities to return per page. Discord caps at 100.",
        examples=[25, 50, 100],
    )


class MessageResponse(BaseModel):
    """Simple `{ "message": "..." }` envelope for endpoints with no rich body."""

    message: str = Field(..., description="Operation acknowledgement.", examples=["ok"])


def utcnow_iso() -> str:
    """Return the current UTC time as an ISO-8601 string."""

    return datetime.utcnow().isoformat() + "Z"
