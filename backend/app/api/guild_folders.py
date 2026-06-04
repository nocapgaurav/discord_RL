"""Server-rail arrangement endpoints — Discord's `guild_folders` model.

Persists the per-user ordered list of guild-or-folder entries that drives the
left-side server rail. One PATCH replaces the whole arrangement (matching how
every drag-and-drop drop computes the next state in one shot).

The structure is stored as JSON on `user_settings.guild_folders`. Null means
"first read"; the GET handler lazy-initialises it to one `{kind:"guild"}`
entry per joined guild so the first paint shows everything top-level.
"""

from __future__ import annotations

import json
from typing import Annotated, List, Literal, Optional, Union

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import DbSession
from app.config import settings
from app.models.servers import ServerMember
from app.models.user_settings import UserSettings
from app.schemas.common import ErrorResponse

# ─────────────────────────────────────────────────────────────────────────────
# Pydantic models
# ─────────────────────────────────────────────────────────────────────────────


class GuildEntry(BaseModel):
    """A single top-level guild in the rail (not wrapped in a folder)."""

    kind: Literal["guild"] = Field(
        ...,
        description="Discriminator tag — always `'guild'` for this variant.",
        examples=["guild"],
    )
    guild_id: int = Field(
        ...,
        ge=1,
        description="ID of the guild the user belongs to.",
        examples=[1, 2],
    )


class FolderEntry(BaseModel):
    """A folder grouping ≥ 1 guilds. Folders never nest inside other folders."""

    kind: Literal["folder"] = Field(
        ...,
        description="Discriminator tag — always `'folder'` for this variant.",
        examples=["folder"],
    )
    folder_id: int = Field(
        ...,
        ge=1,
        description=(
            "Monotonic identifier scoped to this user's arrangement. The "
            "frontend assigns `max(existing folder_ids) + 1` when wrapping "
            "two guilds into a new folder."
        ),
        examples=[1, 2],
    )
    name: Optional[str] = Field(
        default=None,
        max_length=100,
        description="Optional display name. Null = render with no label.",
        examples=["Games", None],
    )
    color: Optional[str] = Field(
        default=None,
        pattern=r"^#[0-9a-fA-F]{6}$",
        description=(
            "Optional 6-digit hex tint applied to the folder mini-grid. Null "
            "= renderer falls back to a neutral grey."
        ),
        examples=["#5865f2", None],
    )
    guild_ids: List[int] = Field(
        ...,
        min_length=1,
        description=(
            "Ordered list of guild IDs inside the folder. Must contain at "
            "least one entry (folders that lose their last guild are "
            "deleted by the caller before PATCH)."
        ),
        examples=[[2, 5]],
    )


# Discriminated union — Pydantic picks the variant from the `kind` tag.
GuildFolderEntry = Annotated[
    Union[GuildEntry, FolderEntry], Field(discriminator="kind")
]


class GuildFoldersResponse(BaseModel):
    """The full rail arrangement for the signed-in user."""

    entries: List[GuildFolderEntry] = Field(
        ...,
        description=(
            "Top-level entries in display order — each is either a single "
            "`guild` or a `folder` containing guild IDs."
        ),
    )


class GuildFoldersPatch(BaseModel):
    """Body for `PATCH /users/@me/guild-folders` — replaces the whole list."""

    entries: List[GuildFolderEntry] = Field(
        ...,
        description=(
            "Complete new arrangement. Every referenced `guild_id` must "
            "belong to the current user; each `guild_id` and each "
            "`folder_id` must appear at most once."
        ),
    )


router = APIRouter(tags=["GuildFolders"])


# ─────────────────────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────────────────────


def _user_guild_ids(db: Session, user_id: int) -> List[int]:
    """All guild IDs the user is a member of, ordered by `server_id`."""
    rows = (
        db.execute(
            select(ServerMember.server_id)
            .where(ServerMember.user_id == user_id)
            .order_by(ServerMember.server_id)
        )
        .scalars()
        .all()
    )
    return list(rows)


def _parse_stored(
    stored: Optional[str],
) -> List[Union[GuildEntry, FolderEntry]]:
    """Deserialize the JSON column. Returns [] on null or malformed data so a
    corrupted row self-heals to lazy-initialise on next read."""
    if not stored:
        return []
    try:
        raw = json.loads(stored)
    except (json.JSONDecodeError, ValueError):
        return []
    if not isinstance(raw, list):
        return []
    out: List[Union[GuildEntry, FolderEntry]] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        kind = item.get("kind")
        try:
            if kind == "guild":
                out.append(GuildEntry.model_validate(item))
            elif kind == "folder":
                out.append(FolderEntry.model_validate(item))
        except Exception:
            # Skip a single bad entry rather than throwing the whole row away.
            continue
    return out


def _reconcile(
    entries: List[Union[GuildEntry, FolderEntry]],
    membership: List[int],
) -> List[Union[GuildEntry, FolderEntry]]:
    """Drop references to guilds the user no longer belongs to; append any new
    memberships as top-level guilds. Also drops folders that become empty."""
    member_set = set(membership)
    seen: set[int] = set()
    out: List[Union[GuildEntry, FolderEntry]] = []
    for entry in entries:
        if isinstance(entry, GuildEntry):
            if entry.guild_id in member_set and entry.guild_id not in seen:
                seen.add(entry.guild_id)
                out.append(entry)
        else:
            kept = [g for g in entry.guild_ids if g in member_set and g not in seen]
            for g in kept:
                seen.add(g)
            # A folder is kept as long as it has ≥1 guild — a one-guild folder
            # stays a folder (it does NOT auto-dissolve). Only a folder that
            # loses all of its guilds is dropped.
            if kept:
                out.append(
                    FolderEntry(
                        kind="folder",
                        folder_id=entry.folder_id,
                        name=entry.name,
                        color=entry.color,
                        guild_ids=kept,
                    )
                )
    # Append memberships not referenced anywhere as top-level guilds.
    for g in membership:
        if g not in seen:
            out.append(GuildEntry(kind="guild", guild_id=g))
    return out


def _serialize(
    entries: List[Union[GuildEntry, FolderEntry]],
) -> str:
    return json.dumps([e.model_dump() for e in entries])


def _ensure_settings_row(db: Session, user_id: int) -> UserSettings:
    row = db.get(UserSettings, user_id)
    if row is None:
        row = UserSettings(user_id=user_id)
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


# ─────────────────────────────────────────────────────────────────────────────
# Endpoints
# ─────────────────────────────────────────────────────────────────────────────


@router.get(
    "/users/@me/guild-folders",
    response_model=GuildFoldersResponse,
    summary="Get the current-user's server-rail arrangement",
    description=(
        "Returns the persisted ordered list of guild-or-folder entries that "
        "drives the left-side server rail.\n\n"
        "**Auto-reconciliation:** the response is reconciled against the "
        "user's current guild memberships before being returned — guilds "
        "the user has left are dropped, folders that lose their last guild "
        "are dropped, and any joined-but-not-yet-arranged guild is appended "
        "to the top level. The stored column is *not* rewritten by GET; "
        "persistence happens on the next PATCH.\n\n"
        "**First-ever read:** when the column is null, the response is the "
        "user's current memberships as top-level `guild` entries."
    ),
    response_description="Ordered arrangement (top-level entries).",
    responses={200: {"description": "OK."}},
)
def get_guild_folders(db: Session = DbSession) -> GuildFoldersResponse:
    row = _ensure_settings_row(db, settings.current_user_id)
    membership = _user_guild_ids(db, settings.current_user_id)
    entries = _reconcile(_parse_stored(row.guild_folders), membership)
    return GuildFoldersResponse(entries=entries)


@router.patch(
    "/users/@me/guild-folders",
    response_model=GuildFoldersResponse,
    summary="Replace the current-user's server-rail arrangement",
    description=(
        "Replaces the full arrangement in one shot — the drag-and-drop "
        "frontend always sends the complete new list after every drop, "
        "matching how Discord's web client behaves.\n\n"
        "**Validation**\n"
        "- Every `guild_id` referenced (top-level or inside a folder) must "
        "  be a current membership of the signed-in user (422 otherwise).\n"
        "- Each `guild_id` may appear **at most once** across the entire "
        "  arrangement (422 on duplicates).\n"
        "- Each `folder_id` must appear at most once (422 on duplicates).\n"
        "- Folders must contain ≥ 1 guild (enforced by Pydantic).\n"
        "- Folder `name` ≤ 100 chars; `color` must match `^#[0-9a-fA-F]{6}$` "
        "  (enforced by Pydantic).\n\n"
        "**No nesting:** folder entries hold only guild IDs by construction."
    ),
    response_description="The updated arrangement (post-reconciliation).",
    responses={
        200: {"description": "OK."},
        422: {
            "description": (
                "Validation failed — unknown guild_id, duplicate guild_id, "
                "duplicate folder_id, or malformed entry."
            ),
            "model": ErrorResponse,
        },
    },
)
def patch_guild_folders(
    payload: GuildFoldersPatch, db: Session = DbSession
) -> GuildFoldersResponse:
    row = _ensure_settings_row(db, settings.current_user_id)
    membership = set(_user_guild_ids(db, settings.current_user_id))

    seen_guilds: set[int] = set()
    seen_folders: set[int] = set()
    for entry in payload.entries:
        if isinstance(entry, GuildEntry):
            if entry.guild_id not in membership:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Guild {entry.guild_id} is not a current membership.",
                )
            if entry.guild_id in seen_guilds:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Guild {entry.guild_id} appears more than once.",
                )
            seen_guilds.add(entry.guild_id)
        else:
            if entry.folder_id in seen_folders:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Folder {entry.folder_id} appears more than once.",
                )
            seen_folders.add(entry.folder_id)
            for guild_id in entry.guild_ids:
                if guild_id not in membership:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=f"Guild {guild_id} is not a current membership.",
                    )
                if guild_id in seen_guilds:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail=f"Guild {guild_id} appears more than once.",
                    )
                seen_guilds.add(guild_id)

    # Convert Pydantic entries to concrete variants for storage helpers.
    concrete: List[Union[GuildEntry, FolderEntry]] = list(payload.entries)
    row.guild_folders = _serialize(concrete)
    db.commit()
    db.refresh(row)

    # Echo back the reconciled view — same shape GET would return now.
    membership_list = sorted(membership)
    reconciled = _reconcile(_parse_stored(row.guild_folders), membership_list)
    return GuildFoldersResponse(entries=reconciled)
