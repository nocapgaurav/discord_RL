"""Pydantic schemas for roles + permissions."""

from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field

from app.schemas.common import OrmModel


class RoleCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100, examples=["Admin"])
    color: int = Field(default=0, ge=0, le=0xFFFFFF)
    hoist: bool = False
    mentionable: bool = False
    permissions_bits: str = Field(default="0", pattern=r"^\d+$")
    position: int = Field(
        default=0,
        ge=0,
        examples=[0],
        description=(
            "Ignored on create. New roles are always placed just above the "
            "`@everyone` role (position 1); use the reorder endpoint to move "
            "them afterwards."
        ),
    )


class RoleUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=100)
    color: Optional[int] = Field(default=None, ge=0, le=0xFFFFFF)
    hoist: Optional[bool] = None
    mentionable: Optional[bool] = None
    permissions_bits: Optional[str] = Field(default=None, pattern=r"^\d+$")
    position: Optional[int] = Field(default=None, ge=0)
    icon_url: Optional[str] = None
    unicode_emoji: Optional[str] = None


class RoleResponse(OrmModel):
    role_id: int
    server_id: int
    name: str
    color: int
    position: int
    icon_url: Optional[str] = None
    unicode_emoji: Optional[str] = None
    is_default: int
    hoist: int
    mentionable: int
    permissions_bits: str


class PermissionResponse(OrmModel):
    id: int
    key: str
    category: str
    bit_position: int
    description: Optional[str] = None
    label: Optional[str] = Field(
        default=None,
        description="Discord's official display label. Null falls back to the title-cased key.",
        examples=["Create Invite"],
    )
    elevated: int = Field(
        default=0,
        ge=0,
        le=1,
        description="1 when this permission should show the Elevated badge in Mod View.",
        examples=[0],
    )
    moderator: int = Field(
        default=0,
        ge=0,
        le=1,
        description="1 when this permission should show the Moderator badge in Mod View.",
        examples=[1],
    )


class EffectivePermissionsResponse(BaseModel):
    """A member's computed effective permissions (server- or channel-level)."""

    bits: str = Field(
        ...,
        pattern=r"^\d+$",
        description="Effective permission bitfield as a decimal string (BigInt-safe).",
        examples=["0", "1374389534957"],
    )
    permissions: list[str] = Field(
        ...,
        description="The permission keys the member effectively has, in bit order.",
        examples=[["view_channels", "send_messages", "read_message_history"]],
    )
    is_owner: bool = Field(
        ..., description="True if the member is the guild owner (bypasses all checks)."
    )
    is_admin: bool = Field(
        ...,
        description="True if the member is owner OR has the `administrator` permission.",
    )


class RoleReorderItem(BaseModel):
    """A single role's new placement in a bulk reorder."""

    role_id: int = Field(..., description="Id of the role being repositioned.", examples=[5])
    position: int = Field(
        ...,
        ge=0,
        description="New position. Higher = higher in the hierarchy; @everyone stays 0.",
        examples=[2],
    )


class RoleReorderRequest(BaseModel):
    """Body for `PATCH /api/guilds/{guild_id}/roles` — bulk reorder."""

    roles: list[RoleReorderItem] = Field(
        ..., min_length=1, description="Every role whose position changed."
    )
