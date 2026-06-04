"""Per-category permission overwrites — mirrors channel overwrites but keyed by
category. Channels under a category copy these on creation and via "Sync Now"
(copy-based sync). All mutations require guild-level ``manage_roles`` (owner /
admin bypass). Only channel-applicable permission bits are accepted.
"""

from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import DbSession, require_guild_permission
from app.config import settings
from app.models.channels import CategoryPermissionOverwrite
from app.models.rbac import Role
from app.models.servers import Server, ServerCategory, ServerMember
from app.schemas.channels import CategoryOverwriteResponse, ChannelOverwriteUpsert
from app.schemas.common import ErrorResponse
from app.services import permission_service

router = APIRouter(tags=["Channels"])


def _to_response(db: Session, ow: CategoryPermissionOverwrite) -> CategoryOverwriteResponse:
    if ow.role_id is not None:
        target_id, ow_type = ow.role_id, "role"
    elif ow.user_id is not None:
        target_id, ow_type = ow.user_id, "member"
    else:
        raise ValueError(f"Category overwrite {ow.id} has neither role_id nor user_id set.")
    return CategoryOverwriteResponse(
        id=ow.id,
        category_id=ow.category_id,
        type=ow_type,
        target_id=target_id,
        role_id=ow.role_id,
        user_id=ow.user_id,
        allow_bits=ow.allow_bits,
        deny_bits=ow.deny_bits,
        allow=permission_service.decode_bits(db, int(ow.allow_bits or "0")),
        deny=permission_service.decode_bits(db, int(ow.deny_bits or "0")),
    )


def _get_category(db: Session, guild_id: int, category_id: int) -> ServerCategory:
    cat = db.get(ServerCategory, category_id)
    if cat is None or cat.server_id != guild_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Category not found in this guild."
        )
    return cat


@router.get(
    "/guilds/{guild_id}/categories/{category_id}/permissions",
    response_model=List[CategoryOverwriteResponse],
    summary="List a category's permission overwrites",
    description=(
        "Returns every role/member allow-deny overwrite on the category. Requires "
        "guild-level `manage_roles` (owner/admin bypass)."
    ),
    response_description="Array of category overwrite objects (with decoded key lists).",
    responses={
        200: {"description": "OK."},
        403: {"description": "Missing manage_roles.", "model": ErrorResponse},
        404: {"description": "Category not found.", "model": ErrorResponse},
    },
)
def list_category_overwrites(
    guild_id: int,
    category_id: int,
    _g: Server = Depends(require_guild_permission("manage_roles")),
    db: Session = DbSession,
) -> List[CategoryOverwriteResponse]:
    _get_category(db, guild_id, category_id)
    rows = (
        db.execute(
            select(CategoryPermissionOverwrite).where(
                CategoryPermissionOverwrite.category_id == category_id
            )
        )
        .scalars()
        .all()
    )
    return [_to_response(db, ow) for ow in rows]


@router.put(
    "/guilds/{guild_id}/categories/{category_id}/permissions/{overwrite_id}",
    response_model=CategoryOverwriteResponse,
    summary="Create or update a category permission overwrite",
    description=(
        "Upserts the allow/deny bitfields for a role (`type=role`) or member "
        "(`type=member`) on the category. Requires guild-level `manage_roles`; "
        "only channel-applicable permission bits are accepted (server-only perms "
        "→ 422); you cannot grant/deny a permission you don't hold (owner/admin "
        "bypass). Existing channels are NOT auto-resynced — they show "
        "'not synced' until 'Sync Now'."
    ),
    response_description="The upserted category overwrite.",
    responses={
        200: {"description": "Overwrite saved."},
        403: {"description": "Missing permission.", "model": ErrorResponse},
        404: {"description": "Category/role/member not found.", "model": ErrorResponse},
        422: {"description": "Invalid / server-only permission bits.", "model": ErrorResponse},
    },
)
def upsert_category_overwrite(
    guild_id: int,
    category_id: int,
    overwrite_id: int,
    payload: ChannelOverwriteUpsert,
    _g: Server = Depends(require_guild_permission("manage_roles")),
    db: Session = DbSession,
) -> CategoryOverwriteResponse:
    _get_category(db, guild_id, category_id)
    allow = int(payload.allow)
    deny = int(payload.deny)
    all_perms = permission_service.all_permissions(db)
    if allow & ~all_perms or deny & ~all_perms:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Unknown permission bit set.",
        )
    if allow & deny:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="A permission cannot be both allowed and denied.",
        )
    if (allow | deny) & ~permission_service.channel_scoped_mask(db):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Permission is not valid as a channel overwrite (server-only).",
        )

    # Privilege guard: cannot allow/deny bits you don't hold (owner/admin exempt).
    actor_base, is_owner, is_admin = permission_service.compute_base_permissions_detailed(
        db, guild_id, settings.current_user_id
    )
    if not (is_owner or is_admin) and (allow | deny) & ~actor_base:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot grant or deny permissions you do not have.",
        )

    existing: Optional[CategoryPermissionOverwrite]
    if payload.type == "role":
        role = db.get(Role, overwrite_id)
        if role is None or role.server_id != guild_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Role not found in this guild."
            )
        existing = db.execute(
            select(CategoryPermissionOverwrite).where(
                CategoryPermissionOverwrite.category_id == category_id,
                CategoryPermissionOverwrite.role_id == overwrite_id,
            )
        ).scalar_one_or_none()
    else:  # member
        member = db.execute(
            select(ServerMember).where(
                ServerMember.server_id == guild_id,
                ServerMember.user_id == overwrite_id,
            )
        ).scalar_one_or_none()
        if member is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Member not found in this guild."
            )
        existing = db.execute(
            select(CategoryPermissionOverwrite).where(
                CategoryPermissionOverwrite.category_id == category_id,
                CategoryPermissionOverwrite.user_id == overwrite_id,
            )
        ).scalar_one_or_none()

    if existing is None:
        existing = CategoryPermissionOverwrite(
            category_id=category_id,
            role_id=overwrite_id if payload.type == "role" else None,
            user_id=overwrite_id if payload.type == "member" else None,
            allow_bits=str(allow),
            deny_bits=str(deny),
        )
        db.add(existing)
    else:
        existing.allow_bits = str(allow)
        existing.deny_bits = str(deny)
    db.commit()
    db.refresh(existing)
    return _to_response(db, existing)


@router.delete(
    "/guilds/{guild_id}/categories/{category_id}/permissions/{overwrite_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Delete a category permission overwrite",
    description=(
        "Removes the overwrite for the role/member target on the category. "
        "Idempotent (204 even when absent). `type` query param disambiguates."
    ),
    response_description="No content.",
    responses={
        204: {"description": "Deleted (or already absent)."},
        403: {"description": "Missing manage_roles.", "model": ErrorResponse},
        404: {"description": "Category not found.", "model": ErrorResponse},
    },
)
def delete_category_overwrite(
    guild_id: int,
    category_id: int,
    overwrite_id: int,
    overwrite_type: str = Query(
        ...,
        alias="type",
        pattern=r"^(role|member)$",
        description="`role` or `member` — disambiguates the target id.",
    ),
    _g: Server = Depends(require_guild_permission("manage_roles")),
    db: Session = DbSession,
) -> None:
    _get_category(db, guild_id, category_id)
    query = select(CategoryPermissionOverwrite).where(
        CategoryPermissionOverwrite.category_id == category_id
    )
    if overwrite_type == "role":
        query = query.where(CategoryPermissionOverwrite.role_id == overwrite_id)
    else:
        query = query.where(CategoryPermissionOverwrite.user_id == overwrite_id)
    overwrite = db.execute(query).scalar_one_or_none()
    if overwrite is not None:
        db.delete(overwrite)
        db.commit()
