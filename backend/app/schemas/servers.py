"""Pydantic schemas for guilds (servers) and members."""

from __future__ import annotations

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import OrmModel
from app.schemas.messages import MessageResponse


class GuildBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=100, examples=["Test Server"])
    description: Optional[str] = Field(default=None, max_length=300)
    icon_url: Optional[str] = None
    banner_url: Optional[str] = None
    verification_level: str = Field(
        default="none",
        pattern=r"^(none|low|medium|high|very_high)$",
        examples=["none"],
    )
    default_message_notifications: str = Field(
        default="mentions", pattern=r"^(all|mentions)$"
    )
    explicit_content_filter: str = Field(
        default="disabled",
        pattern=r"^(disabled|members_without_roles|all_members)$",
    )
    preferred_locale: str = Field(default="en-US", max_length=16)
    is_community: bool = False
    banner_swatch_index: int = Field(
        default=0,
        ge=0,
        le=9,
        description="Selected preset-banner index (0–9) shown in the Server Profile preview.",
        examples=[0],
    )
    private_profile: bool = Field(
        default=True,
        description="If true, only server members can view the server profile.",
        examples=[True],
    )
    system_channel_id: Optional[int] = Field(
        default=None,
        description="Channel id where Discord posts system messages (join / boost / setup tips). Null = no system messages.",
        examples=[1],
    )
    system_channel_flags: int = Field(
        default=0,
        ge=0,
        le=63,
        description=(
            "Bitfield of suppress flags for the system channel. Bits: 1=join, "
            "2=premium, 4=guild reminder, 8=join reply, 16=role-sub purchase, "
            "32=role-sub purchase reply. Each set bit DISABLES that message."
        ),
        examples=[0],
    )


class GuildCreate(GuildBase):
    """Body for `POST /api/guilds`."""


class GuildUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    description: Optional[str] = Field(default=None, max_length=300)
    icon_url: Optional[str] = None
    banner_url: Optional[str] = None
    verification_level: Optional[str] = Field(default=None, pattern=r"^(none|low|medium|high|very_high)$")
    default_message_notifications: Optional[str] = Field(default=None, pattern=r"^(all|mentions)$")
    explicit_content_filter: Optional[str] = Field(
        default=None, pattern=r"^(disabled|members_without_roles|all_members)$"
    )
    preferred_locale: Optional[str] = Field(default=None, max_length=16)
    banner_swatch_index: Optional[int] = Field(default=None, ge=0, le=9)
    private_profile: Optional[bool] = None
    system_channel_id: Optional[int] = Field(default=None)
    system_channel_flags: Optional[int] = Field(default=None, ge=0, le=63)


class GuildOwnerTransfer(BaseModel):
    """Request body for transferring guild ownership to another member.

    Only the current owner may perform the transfer; the target must already be
    a member of the guild. After the transfer the previous owner keeps their
    membership and roles but loses owner-only capabilities.
    """

    user_id: int = Field(
        ...,
        gt=0,
        description="The id of the member who becomes the new server owner.",
        examples=[42],
    )


class GuildResponse(OrmModel):
    server_id: int
    name: str
    owner_id: int
    icon_url: Optional[str] = None
    banner_url: Optional[str] = None
    description: Optional[str] = None
    verification_level: str
    default_message_notifications: str
    explicit_content_filter: str
    preferred_locale: str
    boost_count: int
    boost_level: int
    is_community: int
    is_discoverable: int
    banner_swatch_index: int
    private_profile: bool
    invites_paused: bool = Field(
        ...,
        description=(
            "Whether new invite links are currently paused for the guild. When "
            "`true`, the server temporarily rejects creating or using new invites."
        ),
        examples=[False],
    )
    system_channel_id: Optional[int] = None
    system_channel_flags: int
    created_at: datetime
    updated_at: datetime

    @field_validator("private_profile", "invites_paused", mode="before")
    @classmethod
    def _int_to_bool(cls, v: object) -> object:
        return bool(v) if isinstance(v, int) else v


class GuildCategoryResponse(OrmModel):
    """A channel category (``server_categories`` row) used to group channels in the sidebar."""

    category_id: int = Field(..., description="Primary key of the category.", examples=[6])
    server_id: int = Field(..., description="Guild this category belongs to.", examples=[3])
    name: str = Field(..., description="Display name of the category.", examples=["Text Channels"])
    position: int = Field(..., description="Sort order within the guild (ascending).", examples=[0])


class CategoryCreate(BaseModel):
    """Body for `POST /api/guilds/{guild_id}/categories`."""

    name: str = Field(
        ...,
        min_length=1,
        max_length=100,
        description="Display name of the new category.",
        examples=["Text Channels", "Important"],
    )


class CategoryUpdate(BaseModel):
    """Body for `PATCH /api/guilds/{guild_id}/categories/{category_id}`."""

    name: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=100,
        description="New display name.",
        examples=["Announcements"],
    )
    position: Optional[int] = Field(
        default=None,
        ge=0,
        description="New zero-based sort order within the guild.",
        examples=[2],
    )


class CategoryReorderItem(BaseModel):
    """A single category's new placement in a bulk reorder."""

    category_id: int = Field(
        ..., description="Id of the category being repositioned.", examples=[6]
    )
    position: int = Field(
        ...,
        ge=0,
        description="New zero-based sort order within the guild.",
        examples=[0],
    )


class CategoryReorderRequest(BaseModel):
    """Body for `PATCH /api/guilds/{guild_id}/categories` — bulk reorder."""

    categories: List[CategoryReorderItem] = Field(
        ..., min_length=1, description="Every category whose position changed."
    )


class MemberRole(BaseModel):
    """A single role assigned to a guild member — the minimal subset the
    member-profile popout needs to render a colored chip."""

    role_id: int = Field(..., description="Primary key of the role.", examples=[42])
    name: str = Field(..., description="Role name shown on the chip.", examples=["Admin", "Moderator"])
    color: int = Field(
        default=0,
        ge=0,
        le=0xFFFFFF,
        description="Role color as a 24-bit integer (0 = no color / default grey).",
        examples=[15277667],
    )
    position: int = Field(default=0, description="Sort position; higher = displayed first.", examples=[3])


class InviterSummary(BaseModel):
    """The user who created the invite a member joined through — backs the
    Mod View Account section's "Invited by {user}" line. Resolved only on the
    single-member detail endpoint (not the bulk list, to avoid an N+1)."""

    user_id: int = Field(..., description="Inviter's user id.", examples=[1])
    username: Optional[str] = Field(default=None, description="Inviter's handle.", examples=["naverdo"])
    display_name: Optional[str] = Field(default=None, description="Inviter's display name.", examples=["Navi"])
    avatar_url: Optional[str] = Field(
        default=None,
        description="Inviter's avatar URL.",
        examples=["/uploads/avatars/1.png"],
    )


class GuildMemberResponse(OrmModel):
    member_id: int
    server_id: int
    user_id: int
    nickname: Optional[str] = None
    pronouns: Optional[str] = Field(
        default=None,
        max_length=128,
        description="Short human-readable pronouns for the member.",
        examples=["they/them", "she/her"],
    )
    bio: Optional[str] = Field(
        default=None,
        max_length=128,
        description="Short user bio shown on the member profile.",
        examples=["Engineer, NY", "Loves cats"],
    )
    avatar_url: Optional[str] = None
    joined_at: datetime
    pending_verification: int
    join_method: Optional[str] = None
    join_source_id: Optional[str] = Field(
        default=None,
        description=(
            "Specific invite code (or vanity name) the member joined through, "
            "when `join_method` is invite-based. Backs the Members table's "
            "`Join Method` column + its invite-code filter."
        ),
        examples=["4679AjcF"],
    )
    communication_disabled_until: Optional[datetime] = Field(
        default=None,
        description=(
            "Timeout expiry (UTC). When set + still in the future, the member "
            "cannot send messages in this guild. NULL means no active timeout."
        ),
    )
    # Hydrated user fields (populated by the list endpoint's bulk loader so
    # the right-side member panel can render avatar + name + status without
    # extra round-trips). May be null when the user row was hard-deleted.
    username: Optional[str] = Field(default=None, description="The user's unique handle.")
    display_name: Optional[str] = Field(default=None, description="The user's display name, falls back to username.")
    user_avatar_url: Optional[str] = Field(default=None, description="The user's account-level avatar (member.avatar_url overrides this for the guild).")
    status: Optional[str] = Field(default=None, description="User presence: `online`, `idle`, `dnd`, `offline`.", examples=["online"])
    user_created_at: Optional[datetime] = Field(
        default=None,
        description=(
            "When the user's Discord account was created (account age). Shown in "
            "the Server Settings member table's `Joined Discord` column and used "
            "by its date-range filter. Null if the user row was hard-deleted."
        ),
        examples=["2019-06-10T18:00:00"],
    )
    top_role_color: Optional[str] = Field(default=None, description="Hex (#RRGGBB) of the member's highest colored role in this guild, or null.", examples=["#f23f43"])
    is_owner: bool = Field(default=False, description="True if this member is the guild owner.")
    roles: list[MemberRole] = Field(
        default_factory=list,
        description=(
            "The member's assigned roles in this guild (highest position first). "
            "Used by the member-profile popout to render role chips. Empty when "
            "the member has no roles beyond @everyone."
        ),
        examples=[[{"role_id": 42, "name": "Admin", "color": 15277667, "position": 3}]],
    )
    hoist_role: Optional[MemberRole] = Field(
        default=None,
        description=(
            "The member's highest-positioned HOISTED role (the one that decides "
            "which section the member-list panel groups them under). Null when "
            "the member has no hoisted role — those members fall into the default "
            "section. Offline members are always grouped under Offline regardless."
        ),
        examples=[{"role_id": 7, "name": "Moderator", "color": 3447003, "position": 9}],
    )
    role_ids: list[int] = Field(
        default_factory=list,
        description="Role ids assigned to this member in this guild (excludes the implicit @everyone).",
        examples=[[3, 7]],
    )
    inviter: Optional[InviterSummary] = Field(
        default=None,
        description=(
            "The user who created the invite this member joined through, resolved "
            "from `join_source_id`. Populated only by the single-member detail "
            "endpoint (Mod View's 'Invited by'); null on the bulk list or when the "
            "invite/inviter can't be resolved (e.g. manual joins)."
        ),
        examples=[{"user_id": 1, "username": "naverdo", "display_name": "Navi", "avatar_url": None}],
    )


class MemberActivityResponse(BaseModel):
    """A member's message activity within a guild — backs the Mod View
    'Server Activity' section (Messages / Links / Media counts)."""

    messages: int = Field(..., ge=0, description="Total non-deleted messages the member sent in this guild.", examples=[4])
    links: int = Field(..., ge=0, description="Of those, how many contain a link.", examples=[0])
    media: int = Field(..., ge=0, description="Of those, how many have an attachment (media).", examples=[0])


class ActivityChannelInfo(OrmModel):
    """Minimal channel metadata for the Mod View 'Server Activity' drill-down,
    used to render the per-channel-run header (``# name`` + the category/section
    the channel sits in)."""

    channel_id: int = Field(..., description="Channel primary key.", examples=[3])
    name: Optional[str] = Field(default=None, description="Channel name (no leading #).", examples=["random"])
    type: str = Field(..., description="Channel type discriminator.", examples=["text"])
    category_id: Optional[int] = Field(default=None, description="Parent category id, if any.", examples=[6])
    category_name: Optional[str] = Field(
        default=None,
        description="Parent category name — the 'section' the channel sits in.",
        examples=["Text Channels"],
    )


class MemberMessagesResponse(BaseModel):
    """A page of a member's messages within a guild — backs the Mod View
    'Server Activity' drill-down. Carries fully-hydrated messages (identical
    shape to the channel feed so they render the same), numbered-pagination
    metadata, and a channel lookup for the per-channel-run headers."""

    items: List[MessageResponse] = Field(
        default_factory=list,
        description="Hydrated messages for this page, newest first.",
        examples=[[]],
    )
    total: int = Field(..., ge=0, description="Total matching messages across all pages.", examples=[2285])
    page: int = Field(..., ge=1, description="Current 1-based page.", examples=[1])
    pages: int = Field(..., ge=0, description="Total number of pages (0 when there are no results).", examples=[92])
    channels: dict[str, ActivityChannelInfo] = Field(
        default_factory=dict,
        description="Lookup of `channel_id` (string key) → channel info for every channel on this page.",
        examples=[{"3": {"channel_id": 3, "name": "random", "type": "text", "category_id": 6, "category_name": "Text Channels"}}],
    )


class GuildPruneResponse(BaseModel):
    """Result of a prune count (dry-run) or executed prune — the number of
    inactive members that match (or were removed by) the criteria."""

    pruned: int = Field(
        ...,
        ge=0,
        description="Members matching the prune criteria (count for GET, removed for POST).",
        examples=[2],
    )


class GuildMemberCountResponse(BaseModel):
    """Total number of members in a guild — backs the Server Settings → Members
    footer (``Showing N of <total>``) and its numbered pagination, which need a
    grand total the cursored/offset list endpoint does not return."""

    count: int = Field(
        ...,
        ge=0,
        description="Total members in the guild (all pages, unfiltered).",
        examples=[75],
    )


class GuildMemberPatch(BaseModel):
    nickname: Optional[str] = Field(default=None, max_length=32)
    pronouns: Optional[str] = Field(
        default=None,
        max_length=128,
        description="Short human-readable pronouns for the member.",
        examples=["they/them", "she/her"],
    )
    avatar_url: Optional[str] = None
    bio: Optional[str] = Field(
        default=None,
        max_length=128,
        description="Short user bio shown on the member profile.",
        examples=["Engineer, NY", "Loves cats"],
    )
    communication_disabled_until: Optional[datetime] = Field(
        default=None,
        description=(
            "Timeout expiry (UTC, ISO-8601). Discord caps at 28 days from now; "
            "pass null to lift an active timeout."
        ),
        examples=["2026-05-29T15:00:00Z"],
    )
