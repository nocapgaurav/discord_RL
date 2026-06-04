"""Pydantic schemas for the Users domain."""

from __future__ import annotations

import datetime as dt
from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import OrmModel

USERNAME_PATTERN = r"^[a-z0-9._]+$"


class CustomStatusResponse(BaseModel):
    """Current custom status for a user."""

    text: Optional[str] = Field(default=None, description="Status message text.", examples=["Coding away…"])
    emoji: Optional[str] = Field(default=None, description="Emoji shortcode or unicode.", examples=["💻"])
    expires_at: Optional[datetime] = Field(default=None, description="UTC datetime when the status auto-clears, or null for no expiry.")

    @field_validator("expires_at", mode="after")
    @classmethod
    def expires_at_must_be_utc(cls, value: Optional[datetime]) -> Optional[datetime]:
        """Normalise to timezone-aware UTC.

        DB columns are declared as ``DateTime`` (without ``timezone=True``), so
        SQLAlchemy hands back **naive** datetimes that are UTC by project
        convention (see CLAUDE.md §10). Tag them with UTC tzinfo on read.
        Reject only datetimes whose offset is non-zero — those would silently
        misrepresent the stored UTC value.
        """
        if value is None:
            return value
        if value.tzinfo is None:
            return value.replace(tzinfo=dt.timezone.utc)
        if value.utcoffset() != dt.timedelta(0):
            raise ValueError("expires_at must be a UTC datetime (utcoffset must be zero).")
        return value


class CustomStatusUpdate(BaseModel):
    """PUT body for /users/@me/custom-status — set or clear custom status."""

    text: Optional[str] = Field(default=None, max_length=128, description="Status message text. Null to clear.", examples=["Coding away…"])
    emoji: Optional[str] = Field(default=None, max_length=64, description="Emoji shortcode or unicode.", examples=["💻"])
    expires_at: Optional[datetime] = Field(default=None, description="UTC datetime when the status should be cleared. Null means never.")

    @field_validator("expires_at", mode="after")
    @classmethod
    def expires_at_must_be_utc(cls, value: Optional[datetime]) -> Optional[datetime]:
        """Normalise to timezone-aware UTC.

        DB columns are declared as ``DateTime`` (without ``timezone=True``), so
        SQLAlchemy hands back **naive** datetimes that are UTC by project
        convention (see CLAUDE.md §10). Tag them with UTC tzinfo on read.
        Reject only datetimes whose offset is non-zero — those would silently
        misrepresent the stored UTC value.
        """
        if value is None:
            return value
        if value.tzinfo is None:
            return value.replace(tzinfo=dt.timezone.utc)
        if value.utcoffset() != dt.timedelta(0):
            raise ValueError("expires_at must be a UTC datetime (utcoffset must be zero).")
        return value


class UserProfileResponse(OrmModel):
    """Serialised shape of the ``user_profile`` extension row."""

    user_id: int = Field(..., description="Owner user id.", examples=[1])
    profile_effect: Optional[str] = Field(
        default=None, description="Nitro profile effect asset id.", examples=["effect_123"]
    )
    avatar_decoration_asset: Optional[str] = Field(
        default=None, description="Avatar decoration asset URL.", examples=["/decorations/wings.png"]
    )
    accent_color: Optional[str] = Field(
        default=None, description="Profile accent color as #RRGGBB.", examples=["#5865F2"]
    )
    legacy_username: Optional[str] = Field(
        default=None,
        description="Original username#discriminator string shown as legacy badge.",
        examples=["Navi#1234"],
    )
    hypesquad_house: Optional[str] = Field(
        default=None,
        description="HypeSquad house the user belongs to.",
        examples=["bravery"],
    )
    show_legacy_badge: bool = Field(
        default=True,
        description="Whether the legacy username badge is displayed on the profile.",
        examples=[True],
    )
    server_tag_guild_id: Optional[int] = Field(
        default=None,
        description="Guild id whose tag is displayed next to the username.",
        examples=[123456],
    )


class UserProfileUpdate(BaseModel):
    """PATCH body for ``/api/users/@me/profile`` — all fields optional."""

    show_legacy_badge: Optional[bool] = Field(
        default=None,
        description="Show or hide the legacy username badge.",
        examples=[True],
    )
    server_tag_guild_id: Optional[int] = Field(
        default=None,
        description="Guild id to display as a server tag, or null to clear.",
        examples=[123456],
    )


class UserBase(BaseModel):
    """Common fields shared by Create / Update / Response."""

    username: str = Field(
        ...,
        min_length=2,
        max_length=32,
        pattern=USERNAME_PATTERN,
        description="Lowercase alphanumeric, period, underscore. 2-32 chars per Discord user docs.",
        examples=["naverdo", "hydra.99"],
    )
    display_name: Optional[str] = Field(
        default=None,
        max_length=32,
        description="Display name shown across the app; distinct from the unique username.",
        examples=["Navi", "Hydra"],
    )
    avatar_url: Optional[str] = Field(
        default=None, description="Profile picture URL.", examples=["/images/avatars/1.png"]
    )
    banner_url: Optional[str] = Field(default=None, description="Profile banner image (Nitro-gated).")
    banner_color: Optional[str] = Field(
        default=None,
        max_length=7,
        description="Fallback banner color as `#RRGGBB`.",
        examples=["#5865F2"],
    )
    bio: Optional[str] = Field(default=None, max_length=190, description="About-Me text.")
    pronouns: Optional[str] = Field(default=None, max_length=40)
    status: str = Field(
        default="offline",
        pattern=r"^(online|idle|dnd|invisible|offline)$",
        description="Current online status.",
        examples=["online", "dnd"],
    )


class UserCreate(UserBase):
    email: str = Field(
        ...,
        description="Email address.",
        examples=["navi@example.com"],
        pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$",
    )
    password: str = Field(
        ...,
        min_length=8,
        max_length=128,
        description="Plaintext on the wire; hashed before persistence.",
    )


class UserUpdate(BaseModel):
    """All fields optional — PATCH semantics."""

    username: Optional[str] = Field(
        default=None,
        min_length=2,
        max_length=32,
        pattern=r"^[a-z0-9_.]+$",
        description="Unique account handle. Lowercase letters, numbers, underscores, or periods.",
        examples=["navi", "_intelplayz"],
    )
    display_name: Optional[str] = Field(default=None, max_length=32)
    password: Optional[str] = Field(
        default=None,
        min_length=8,
        max_length=255,
        description=(
            "New password. Must be at least 8 characters. Stored as-is into "
            "`password_hash` for this demo instance (single-user, no auth)."
        ),
    )
    email: Optional[str] = Field(
        default=None,
        max_length=254,
        pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$",
        description="Account email. Must be unique across users.",
        examples=["navi@example.com"],
    )
    phone: Optional[str] = Field(
        default=None,
        max_length=32,
        pattern=r"^\+[1-9]\d{1,14}$",
        description=(
            "Phone number in E.164 form (e.g. `+919100734810`). Send `null` "
            "to remove the existing number."
        ),
        examples=["+919100734810", None],
    )
    avatar_url: Optional[str] = None
    banner_url: Optional[str] = None
    banner_color: Optional[str] = Field(default=None, max_length=7)
    bio: Optional[str] = Field(default=None, max_length=190)
    pronouns: Optional[str] = Field(default=None, max_length=40)
    status: Optional[str] = Field(default=None, pattern=r"^(online|idle|dnd|invisible|offline)$")


class UserResponse(OrmModel):
    user_id: int = Field(..., examples=[1])
    username: str
    display_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = Field(
        default=None,
        description="E.164-style phone number. Optional, demo-only.",
        examples=["+919100734810"],
    )
    password: Optional[str] = Field(
        default=None,
        description=(
            "The user's stored password hash. Exposed to the demo UI so the "
            "'Change your username' dialog can render the existing password "
            "as masked dots and keep the input read-only. Single-user "
            "instance only — never expose this in a multi-tenant build."
        ),
        examples=["$2b$12$abc..."],
    )
    avatar_url: Optional[str] = None
    banner_url: Optional[str] = None
    banner_color: Optional[str] = None
    bio: Optional[str] = None
    pronouns: Optional[str] = None
    status: str
    account_created_at: datetime
    created_at: datetime
    updated_at: datetime
    # Embedded UserProfile fields — present when the profile row exists
    show_legacy_badge: bool = Field(
        default=True,
        description="Whether the legacy username badge is displayed on the profile.",
        examples=[True],
    )
    server_tag_guild_id: Optional[int] = Field(
        default=None,
        description="Guild id whose tag is displayed next to the username.",
        examples=[123456],
    )


class MutualServer(OrmModel):
    """A guild the signed-in user and a target user are both members of —
    backs the user-profile popout's "N Mutual Servers" row + icon facepile."""

    server_id: int = Field(..., description="Primary key of the shared guild.", examples=[3])
    name: str = Field(..., description="Guild name.", examples=["ASRA AI Labs"])
    icon_url: Optional[str] = Field(
        default=None,
        description="Guild icon URL, or null when the guild has no custom icon.",
        examples=["/uploads/guild-icons/3.png"],
    )


class MutualFriend(OrmModel):
    """A user who is accepted friends with BOTH the signed-in user and a target
    user — backs the user-profile modal's "N Mutual Friends" tab."""

    user_id: int = Field(..., description="The mutual friend's id.", examples=[7])
    username: str = Field(..., description="The mutual friend's username.", examples=["nina"])
    display_name: Optional[str] = Field(
        default=None,
        description="The mutual friend's display name, or null to fall back to username.",
        examples=["Nina"],
    )
    avatar_url: Optional[str] = Field(
        default=None,
        description="Avatar URL, or null when the user has no custom avatar.",
        examples=["/uploads/avatars/7.png"],
    )
    status: str = Field(
        default="offline",
        description="Presence for the status dot overlay.",
        examples=["online", "idle", "dnd", "offline"],
    )
