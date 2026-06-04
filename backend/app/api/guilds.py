"""Discord-shaped guild (server) endpoints under ``/api``.

Implements:
- ``POST /guilds`` — create a guild owned by ``@me``
- ``GET /guilds/{id}`` — fetch one
- ``PATCH /guilds/{id}`` — modify
- ``DELETE /guilds/{id}`` — delete
- ``POST /guilds/{id}/icon`` — upload a new server icon
- ``DELETE /guilds/{id}/icon`` — clear the server icon
- ``GET /users/@me/guilds`` — list guilds the current user is in
"""

from __future__ import annotations

import uuid
from typing import List

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import DbSession, require_guild_permission
from app.config import APP_ROOT, settings
from app.models.channels import Channel
from app.models.rbac import Role
from app.models.servers import Server, ServerCategory, ServerMember
from app.schemas.common import ErrorResponse
from app.schemas.servers import (
    CategoryCreate,
    CategoryReorderRequest,
    CategoryUpdate,
    GuildCategoryResponse,
    GuildCreate,
    GuildOwnerTransfer,
    GuildResponse,
    GuildUpdate,
)
from app.services import permission_service

# Server-icon upload constants. Mirrors the avatar upload in users.py — same
# MIME set, same 8 MB cap — but the storage path and URL pattern are
# guild-scoped so the file name carries the server id.
_ALLOWED_ICON_MIME: frozenset[str] = frozenset(
    {"image/jpeg", "image/png", "image/gif", "image/webp"}
)
_ICON_EXTENSIONS: dict[str, str] = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/gif": "gif",
    "image/webp": "webp",
}
_ICON_MAX_BYTES: int = 8 * 1024 * 1024  # 8 MB

router = APIRouter(tags=["Guilds"])


def _get_guild_or_404(db: Session, guild_id: int) -> Server:
    guild = db.get(Server, guild_id)
    if guild is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Guild not found."
        )
    return guild




def _get_category_or_404(db: Session, guild_id: int, category_id: int) -> ServerCategory:
    category = db.get(ServerCategory, category_id)
    if category is None or category.server_id != guild_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Category not found."
        )
    return category


@router.post(
    "/guilds",
    response_model=GuildResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a guild",
    description=(
        "Creates a new server owned by the signed-in user. Mirrors Discord's "
        "`POST /guilds` bootstrap: seeds the default `@everyone` role, a "
        "**Text Channels** category holding a `#general` text channel, a "
        "**Voice Channels** category holding a `General` voice channel, and the "
        "owner's `server_members` row. The new `#general` text channel becomes "
        "the guild's `system_channel_id`."
    ),
    response_description="The newly-created guild.",
    responses={
        201: {"description": "Guild created."},
        422: {"description": "Invalid body.", "model": ErrorResponse},
    },
)
def create_guild(payload: GuildCreate, db: Session = DbSession) -> GuildResponse:
    guild = Server(
        name=payload.name,
        owner_id=settings.current_user_id,
        description=payload.description,
        icon_url=payload.icon_url,
        banner_url=payload.banner_url,
        verification_level=payload.verification_level,
        default_message_notifications=payload.default_message_notifications,
        explicit_content_filter=payload.explicit_content_filter,
        preferred_locale=payload.preferred_locale,
        is_community=int(payload.is_community),
    )
    db.add(guild)
    db.flush()  # populate guild.server_id

    db.add(
        Role(
            server_id=guild.server_id,
            name="@everyone",
            is_default=1,
            position=0,
            # Realistic Discord default-member set (see docs/PERMISSIONS.md §1).
            permissions_bits=str(permission_service.default_everyone_bits(db)),
        )
    )

    # Default channel layout matching a freshly-created Discord server.
    text_category = ServerCategory(server_id=guild.server_id, name="Text Channels", position=0)
    voice_category = ServerCategory(server_id=guild.server_id, name="Voice Channels", position=1)
    db.add_all([text_category, voice_category])
    db.flush()  # populate category ids

    general_text = Channel(
        server_id=guild.server_id,
        category_id=text_category.category_id,
        name="general",
        type="text",
        position=0,
    )
    general_voice = Channel(
        server_id=guild.server_id,
        category_id=voice_category.category_id,
        name="General",
        type="voice",
        position=0,
    )
    db.add_all([general_text, general_voice])
    db.flush()  # populate general_text.channel_id

    guild.system_channel_id = general_text.channel_id

    db.add(
        ServerMember(
            server_id=guild.server_id,
            user_id=settings.current_user_id,
            join_method="manual",
        )
    )
    db.commit()
    db.refresh(guild)
    return GuildResponse.model_validate(guild)


@router.get(
    "/guilds/{guild_id}",
    response_model=GuildResponse,
    summary="Get a guild",
    description="Returns the guild object for the given id.",
    response_description="The guild object.",
    responses={
        200: {"description": "Guild found."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
    },
)
def get_guild(guild_id: int, db: Session = DbSession) -> GuildResponse:
    return GuildResponse.model_validate(_get_guild_or_404(db, guild_id))


@router.patch(
    "/guilds/{guild_id}",
    response_model=GuildResponse,
    summary="Modify a guild",
    description="Patch arbitrary guild fields.",
    response_description="The updated guild.",
    responses={
        200: {"description": "Guild updated."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
    },
)
def patch_guild(
    guild_id: int,
    payload: GuildUpdate,
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("manage_server")),
) -> GuildResponse:
    guild = _get_guild_or_404(db, guild_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(guild, field, value)
    db.commit()
    db.refresh(guild)
    return GuildResponse.model_validate(guild)


@router.delete(
    "/guilds/{guild_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Delete a guild",
    description="Permanently removes the guild and all its dependent rows (CASCADE).",
    response_description="No content.",
    responses={
        204: {"description": "Guild deleted."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
    },
)
def delete_guild(guild_id: int, db: Session = DbSession) -> None:
    guild = _get_guild_or_404(db, guild_id)
    if guild.owner_id != settings.current_user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the server owner can delete the server.",
        )
    db.delete(guild)
    db.commit()


@router.post(
    "/guilds/{guild_id}/owner",
    response_model=GuildResponse,
    summary="Transfer server ownership",
    description=(
        "**Business Context:** Backs Server Settings → Members → member 3-dot menu "
        "→ *Transfer Ownership*. Re-assigns the guild's `owner_id` to another "
        "member. Discord restricts this action to the **current owner** only.\n\n"
        "**Side Effects:** The previous owner keeps their membership and roles but "
        "loses owner-only capabilities (delete server, transfer ownership). The new "
        "owner immediately gains full ownership (implicit administrator).\n\n"
        "**Validation:** The target must already be a member of the guild; "
        "transferring to the current owner is a no-op and is rejected as a 400."
    ),
    response_description="The guild with its updated `owner_id`.",
    responses={
        200: {"description": "Ownership transferred."},
        400: {"description": "Target is already the owner.", "model": ErrorResponse},
        403: {
            "description": "Only the current owner may transfer ownership.",
            "model": ErrorResponse,
        },
        404: {"description": "Guild or target member not found.", "model": ErrorResponse},
    },
)
def transfer_ownership(
    guild_id: int,
    payload: GuildOwnerTransfer,
    db: Session = DbSession,
) -> GuildResponse:
    guild = _get_guild_or_404(db, guild_id)
    if guild.owner_id != settings.current_user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the server owner can transfer ownership.",
        )
    if payload.user_id == guild.owner_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="That member is already the server owner.",
        )
    target = db.scalar(
        select(ServerMember).where(
            ServerMember.server_id == guild_id,
            ServerMember.user_id == payload.user_id,
        )
    )
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The target user is not a member of this server.",
        )
    guild.owner_id = payload.user_id
    db.commit()
    db.refresh(guild)
    return GuildResponse.model_validate(guild)


@router.post(
    "/guilds/{guild_id}/icon",
    response_model=GuildResponse,
    summary="Upload a new server icon",
    description=(
        "**Business Context:** Backs the Server Settings → Server Profile → Change "
        "Server Icon flow. Replaces `servers.icon_url` with the uploaded image. Saves "
        "the file under `frontend/public/uploads/guild-icons/` so Next.js serves it as "
        "a static asset (and `next/image` can optimize it).\n\n"
        "**Validation:** content type must be JPEG / PNG / GIF / WebP; payload ≤ 8 MB.\n\n"
        "**Side Effects:** Writes a `{guild_id}_{uuid12}.{ext}` file to the icons "
        "directory and updates `servers.icon_url` in the same transaction."
    ),
    response_description="The updated guild with the new icon_url.",
    responses={
        200: {"description": "Icon updated."},
        400: {"description": "Unsupported file type or file too large.", "model": ErrorResponse},
        404: {"description": "Guild not found.", "model": ErrorResponse},
    },
)
def upload_guild_icon(
    guild_id: int,
    file: UploadFile = File(
        ...,
        description="Image file (JPEG, PNG, GIF, WebP). Maximum 8 MB.",
    ),
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("manage_server")),
) -> GuildResponse:
    guild = _get_guild_or_404(db, guild_id)

    content_type = (file.content_type or "").split(";")[0].strip().lower()
    if content_type not in _ALLOWED_ICON_MIME:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{content_type}'. Allowed: JPEG, PNG, GIF, WebP.",
        )

    content = file.file.read()
    if len(content) > _ICON_MAX_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File too large ({len(content) // 1024} KB). Maximum size is 8 MB.",
        )

    ext = _ICON_EXTENSIONS[content_type]
    icon_dir = APP_ROOT / "frontend" / "public" / "uploads" / "guild-icons"
    icon_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{guild_id}_{uuid.uuid4().hex[:12]}.{ext}"
    file_path = icon_dir / filename
    file_path.write_bytes(content)

    guild.icon_url = f"/uploads/guild-icons/{filename}"
    guild.icon_animated = 1 if ext == "gif" else 0
    try:
        db.commit()
        db.refresh(guild)
    except Exception:
        db.rollback()
        file_path.unlink(missing_ok=True)
        raise
    return GuildResponse.model_validate(guild)


@router.delete(
    "/guilds/{guild_id}/icon",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Clear the server icon",
    description=(
        "**Business Context:** Backs the Server Settings → Server Profile → Remove "
        "Icon button. Sets `servers.icon_url` to NULL; the server-rail then renders "
        "the acronym fallback.\n\n"
        "**Side Effects:** Updates `servers.icon_url` to NULL. Does NOT delete the "
        "underlying file on disk (cheap to keep around; the row is the source of truth)."
    ),
    response_description="No content.",
    responses={
        204: {"description": "Icon cleared."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
    },
)
def delete_guild_icon(
    guild_id: int,
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("manage_server")),
) -> None:
    guild = _get_guild_or_404(db, guild_id)
    guild.icon_url = None
    guild.icon_animated = 0
    db.commit()


@router.get(
    "/guilds/{guild_id}/categories",
    response_model=List[GuildCategoryResponse],
    summary="List a guild's channel categories",
    description=(
        "Returns every channel category for the guild, ordered by `position`. "
        "Categories group channels in the channel sidebar (e.g. **Text Channels**, "
        "**Voice Channels**)."
    ),
    response_description="Array of category objects (may be empty).",
    responses={
        200: {"description": "OK."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
    },
)
def list_guild_categories(
    guild_id: int, db: Session = DbSession
) -> List[GuildCategoryResponse]:
    _get_guild_or_404(db, guild_id)
    rows = db.execute(
        select(ServerCategory)
        .where(ServerCategory.server_id == guild_id)
        .order_by(ServerCategory.position, ServerCategory.category_id)
    ).scalars().all()
    return [GuildCategoryResponse.model_validate(c) for c in rows]


@router.post(
    "/guilds/{guild_id}/categories",
    response_model=GuildCategoryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a channel category",
    description=(
        "**Business Context:** Adds a new collapsible category to the channel "
        "sidebar. The category is appended to the end of the guild's category list.\n\n"
        "**Side Effects:** Inserts a `server_categories` row with `position` set to "
        "the next free slot."
    ),
    response_description="The newly-created category.",
    responses={
        201: {"description": "Category created."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
        422: {"description": "Invalid body.", "model": ErrorResponse},
    },
)
def create_guild_category(
    guild_id: int,
    payload: CategoryCreate,
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("manage_channels")),
) -> GuildCategoryResponse:
    _get_guild_or_404(db, guild_id)
    max_pos = db.execute(
        select(func.max(ServerCategory.position)).where(
            ServerCategory.server_id == guild_id
        )
    ).scalar()
    category = ServerCategory(
        server_id=guild_id,
        name=payload.name,
        position=0 if max_pos is None else max_pos + 1,
    )
    db.add(category)
    db.commit()
    db.refresh(category)
    return GuildCategoryResponse.model_validate(category)


@router.patch(
    "/guilds/{guild_id}/categories/{category_id}",
    response_model=GuildCategoryResponse,
    summary="Modify a channel category",
    description=(
        "**Business Context:** Renames a category or sets its sort order.\n\n"
        "**Side Effects:** Updates the `server_categories` row in place."
    ),
    response_description="The updated category.",
    responses={
        200: {"description": "Category updated."},
        404: {"description": "Guild or category not found.", "model": ErrorResponse},
        422: {"description": "Invalid body.", "model": ErrorResponse},
    },
)
def patch_guild_category(
    guild_id: int,
    category_id: int,
    payload: CategoryUpdate,
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("manage_channels")),
) -> GuildCategoryResponse:
    _get_guild_or_404(db, guild_id)
    category = _get_category_or_404(db, guild_id, category_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(category, field, value)
    db.commit()
    db.refresh(category)
    return GuildCategoryResponse.model_validate(category)


@router.delete(
    "/guilds/{guild_id}/categories/{category_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Delete a channel category",
    description=(
        "**Business Context:** Removes a category. Channels inside it are **not** "
        "deleted — the `channels.category_id` foreign key is `SET NULL`, so they "
        "fall back to the uncategorized group at the top of the sidebar.\n\n"
        "**Side Effects:** Deletes the `server_categories` row and nulls the "
        "`category_id` of its channels."
    ),
    response_description="No content.",
    responses={
        204: {"description": "Category deleted."},
        404: {"description": "Guild or category not found.", "model": ErrorResponse},
    },
)
def delete_guild_category(
    guild_id: int,
    category_id: int,
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("manage_channels")),
) -> None:
    _get_guild_or_404(db, guild_id)
    category = _get_category_or_404(db, guild_id, category_id)
    # Detach the category's channels so they fall back to the uncategorized group.
    # Done explicitly because SQLite's FK `SET NULL` isn't relied on at runtime.
    for channel in db.execute(
        select(Channel).where(Channel.category_id == category_id)
    ).scalars():
        channel.category_id = None
    db.delete(category)
    db.commit()


@router.patch(
    "/guilds/{guild_id}/categories",
    response_model=List[GuildCategoryResponse],
    summary="Reorder a guild's categories",
    description=(
        "**Business Context:** Persists a drag-and-drop reorder of the sidebar "
        "categories. The client sends every category whose `position` changed.\n\n"
        "**Side Effects:** Updates `position` on each listed category in one "
        "transaction."
    ),
    response_description="The guild's categories after the reorder.",
    responses={
        200: {"description": "Categories reordered."},
        404: {"description": "Guild or a category not found.", "model": ErrorResponse},
        422: {"description": "Invalid body.", "model": ErrorResponse},
    },
)
def reorder_guild_categories(
    guild_id: int,
    payload: CategoryReorderRequest,
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("manage_channels")),
) -> List[GuildCategoryResponse]:
    _get_guild_or_404(db, guild_id)
    # Bulk-fetch the referenced categories in one query (avoids an N+1 over the
    # reorder payload), then validate and mutate from the in-memory map.
    ids = [item.category_id for item in payload.categories]
    cat_map = {
        c.category_id: c
        for c in db.execute(
            select(ServerCategory).where(ServerCategory.category_id.in_(ids))
        ).scalars()
    }
    for item in payload.categories:
        category = cat_map.get(item.category_id)
        if category is None or category.server_id != guild_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Category {item.category_id} not found in this guild.",
            )
        category.position = item.position
    db.commit()
    rows = db.execute(
        select(ServerCategory)
        .where(ServerCategory.server_id == guild_id)
        .order_by(ServerCategory.position, ServerCategory.category_id)
    ).scalars().all()
    return [GuildCategoryResponse.model_validate(c) for c in rows]


@router.get(
    "/users/@me/guilds",
    response_model=List[GuildResponse],
    summary="List guilds the current user is in",
    description="Returns every guild where the signed-in user has a `server_members` row.",
    response_description="Array of guild objects (may be empty).",
    responses={200: {"description": "OK."}},
)
def list_my_guilds(db: Session = DbSession) -> List[GuildResponse]:
    rows = db.execute(
        select(Server)
        .join(ServerMember, ServerMember.server_id == Server.server_id)
        .where(ServerMember.user_id == settings.current_user_id)
        .order_by(Server.server_id)
    ).scalars().all()
    return [GuildResponse.model_validate(g) for g in rows]
