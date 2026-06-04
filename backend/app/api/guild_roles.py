"""Discord-shaped role and permission catalog endpoints."""

from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.api.deps import (
    DbSession,
    assert_can_grant_bits,
    assert_can_manage_role,
    require_guild_permission,
)
from app.models.rbac import Permission, Role
from app.models.servers import Server
from app.schemas.common import ErrorResponse
from app.schemas.rbac import (
    PermissionResponse,
    RoleCreate,
    RoleReorderRequest,
    RoleResponse,
    RoleUpdate,
)

router = APIRouter(tags=["GuildRoles"])
perms_router = APIRouter(tags=["GuildPermissions"])


def _get_role_or_404(db: Session, role_id: int) -> Role:
    role = db.get(Role, role_id)
    if role is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Role not found."
        )
    return role


@router.get(
    "/guilds/{guild_id}/roles",
    response_model=List[RoleResponse],
    summary="List roles in a guild",
    description="Returns roles ordered by ``position`` ascending.",
    response_description="Array of role objects.",
    responses={200: {"description": "OK."}},
)
def list_roles(guild_id: int, db: Session = DbSession) -> List[RoleResponse]:
    rows = db.execute(
        select(Role).where(Role.server_id == guild_id).order_by(Role.position, Role.role_id)
    ).scalars().all()
    return [RoleResponse.model_validate(r) for r in rows]


@router.post(
    "/guilds/{guild_id}/roles",
    response_model=RoleResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a role",
    description=(
        "Creates a new role under the guild. The new role is always placed "
        "**just above** the default `@everyone` role (the lowest custom-role "
        "slot), matching Discord: every existing non-default role shifts up one "
        "position and the new role takes position 1 (`@everyone` stays pinned at "
        "0). Any client-supplied `position` is **ignored** — placement is "
        "authoritative server-side."
    ),
    response_description="The new role.",
    responses={
        201: {"description": "Role created."},
        409: {"description": "Role name already taken.", "model": ErrorResponse},
    },
)
def create_role(
    guild_id: int,
    payload: RoleCreate,
    db: Session = DbSession,
    _guild: Server = Depends(require_guild_permission("manage_roles")),
) -> RoleResponse:
    assert_can_grant_bits(db, guild_id, int(payload.permissions_bits))
    duplicate = db.execute(
        select(Role).where(Role.server_id == guild_id, Role.name == payload.name)
    ).scalar_one_or_none()
    if duplicate is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Role '{payload.name}' already exists in this guild.",
        )
    # New roles land just above @everyone (Discord parity): @everyone is pinned
    # to position 0, so shift every existing non-default role up one and slot the
    # new role in at position 1 (the lowest custom role). The client-supplied
    # `payload.position` is ignored — placement is authoritative server-side.
    db.execute(
        update(Role)
        .where(Role.server_id == guild_id, Role.is_default == 0)
        .values(position=Role.position + 1)
    )
    role = Role(
        server_id=guild_id,
        name=payload.name,
        color=payload.color,
        hoist=int(payload.hoist),
        mentionable=int(payload.mentionable),
        permissions_bits=payload.permissions_bits,
        position=1,
    )
    db.add(role)
    db.commit()
    db.refresh(role)
    return RoleResponse.model_validate(role)


@router.get(
    "/guilds/{guild_id}/roles/{role_id}",
    response_model=RoleResponse,
    summary="Get a role",
    description="Fetches one role.",
    response_description="The role object.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Role not found.", "model": ErrorResponse},
    },
)
def get_role(guild_id: int, role_id: int, db: Session = DbSession) -> RoleResponse:
    role = _get_role_or_404(db, role_id)
    if role.server_id != guild_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Role not found in this guild."
        )
    return RoleResponse.model_validate(role)


@router.patch(
    "/guilds/{guild_id}/roles/{role_id}",
    response_model=RoleResponse,
    summary="Modify a role",
    description="Patches arbitrary role fields.",
    response_description="The updated role.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Role not found.", "model": ErrorResponse},
    },
)
def patch_role(
    guild_id: int,
    role_id: int,
    payload: RoleUpdate,
    db: Session = DbSession,
    _guild: Server = Depends(require_guild_permission("manage_roles")),
) -> RoleResponse:
    role = _get_role_or_404(db, role_id)
    if role.server_id != guild_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Role not found in this guild."
        )
    assert_can_manage_role(db, guild_id, role)
    data = payload.model_dump(exclude_unset=True)
    new_bits = data.get("permissions_bits")
    if new_bits is not None:
        assert_can_grant_bits(db, guild_id, int(new_bits), int(role.permissions_bits or "0"))
    for field, value in data.items():
        if field in {"hoist", "mentionable"} and value is not None:
            setattr(role, field, int(value))
        else:
            setattr(role, field, value)
    db.commit()
    db.refresh(role)
    return RoleResponse.model_validate(role)


@router.delete(
    "/guilds/{guild_id}/roles/{role_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Delete a role",
    description="Deletes a role and cascades the user_roles + role_permissions rows.",
    response_description="No content.",
    responses={
        204: {"description": "Role deleted."},
        404: {"description": "Role not found.", "model": ErrorResponse},
        409: {"description": "Cannot delete the default `@everyone` role.", "model": ErrorResponse},
    },
)
def delete_role(
    guild_id: int,
    role_id: int,
    db: Session = DbSession,
    _guild: Server = Depends(require_guild_permission("manage_roles")),
) -> None:
    role = _get_role_or_404(db, role_id)
    if role.server_id != guild_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Role not found in this guild."
        )
    assert_can_manage_role(db, guild_id, role)
    if role.is_default:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Cannot delete the default @everyone role.",
        )
    db.delete(role)
    db.commit()


@router.patch(
    "/guilds/{guild_id}/roles",
    response_model=List[RoleResponse],
    summary="Reorder roles",
    description=(
        "Bulk-updates role positions (drag-reorder). Higher position = higher in "
        "the hierarchy; the default `@everyone` role is pinned to position 0. "
        "Requires `manage_roles`; a non-owner cannot move a role at or above their "
        "own highest role."
    ),
    response_description="All roles, re-sorted by position.",
    responses={
        200: {"description": "OK."},
        403: {"description": "Missing manage_roles / hierarchy.", "model": ErrorResponse},
        404: {"description": "Role not found in this guild.", "model": ErrorResponse},
        422: {"description": "Invalid reorder (e.g. moving @everyone off position 0).", "model": ErrorResponse},
    },
)
def reorder_roles(
    guild_id: int,
    payload: RoleReorderRequest,
    db: Session = DbSession,
    _guild: Server = Depends(require_guild_permission("manage_roles")),
) -> List[RoleResponse]:
    ids = [item.role_id for item in payload.roles]
    roles = {
        r.role_id: r
        for r in db.execute(
            select(Role).where(Role.server_id == guild_id, Role.role_id.in_(ids))
        ).scalars()
    }
    for item in payload.roles:
        role = roles.get(item.role_id)
        if role is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Role {item.role_id} not found in this guild.",
            )
        if role.is_default and item.position != 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="The @everyone role is pinned to position 0.",
            )
        if not role.is_default and item.position == 0:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Position 0 is reserved for the @everyone role.",
            )
        assert_can_manage_role(db, guild_id, role)
        role.position = item.position
    db.commit()
    rows = (
        db.execute(
            select(Role)
            .where(Role.server_id == guild_id)
            .order_by(Role.position, Role.role_id)
        )
        .scalars()
        .all()
    )
    return [RoleResponse.model_validate(r) for r in rows]


@perms_router.get(
    "/guilds/{guild_id}/permissions",
    response_model=List[PermissionResponse],
    summary="Get the permission catalog",
    description=(
        "Returns the static 50-entry permission catalog grouped by category. "
        "The ``guild_id`` segment is accepted for URL symmetry with Discord — "
        "the catalog is identical across guilds (seeded once in migration 0002)."
    ),
    response_description="Array of permission objects.",
    responses={200: {"description": "OK."}},
)
def list_permissions(guild_id: int, db: Session = DbSession) -> List[PermissionResponse]:
    rows = db.execute(
        select(Permission).order_by(Permission.bit_position)
    ).scalars().all()
    return [PermissionResponse.model_validate(p) for p in rows]
