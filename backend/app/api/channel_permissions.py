"""Per-channel permission overwrites + channel-level effective permissions.

Discord-shaped: ``overwrite_id`` is the target (a role id or a user id); the
body's / query's ``type`` disambiguates. All mutations require channel-level
``manage_roles`` (owner / admin bypass). See ``docs/PERMISSIONS.md``.
"""

from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete as sa_delete
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import DbSession, require_channel_permission, resolve_user_id
from app.config import settings
from app.models.channels import (
    CategoryPermissionOverwrite,
    Channel,
    ChannelPermissionOverwrite,
)
from app.models.rbac import Role
from app.models.servers import ServerMember
from app.schemas.channels import ChannelOverwriteResponse, ChannelOverwriteUpsert
from app.schemas.common import ErrorResponse
from app.schemas.rbac import EffectivePermissionsResponse
from app.services import permission_service

router = APIRouter(tags=["Channels"])


def _to_response(db: Session, ow: ChannelPermissionOverwrite) -> ChannelOverwriteResponse:
    if ow.role_id is not None:
        target_id, ow_type = ow.role_id, "role"
    elif ow.user_id is not None:
        target_id, ow_type = ow.user_id, "member"
    else:
        # The XOR CheckConstraint guarantees exactly one of role_id/user_id is
        # set; this branch only fires on a corrupt row — fail loud, don't mask.
        raise ValueError(f"Overwrite {ow.id} has neither role_id nor user_id set.")
    return ChannelOverwriteResponse(
        id=ow.id,
        channel_id=ow.channel_id,
        type=ow_type,
        target_id=target_id,
        role_id=ow.role_id,
        user_id=ow.user_id,
        allow_bits=ow.allow_bits,
        deny_bits=ow.deny_bits,
        allow=permission_service.decode_bits(db, int(ow.allow_bits or "0")),
        deny=permission_service.decode_bits(db, int(ow.deny_bits or "0")),
    )


@router.get(
    "/channels/{channel_id}/permissions",
    response_model=List[ChannelOverwriteResponse],
    summary="List a channel's permission overwrites",
    description=(
        "Returns every role/member allow-deny overwrite on the channel. Requires "
        "channel-level `manage_roles` (owner/admin bypass)."
    ),
    response_description="Array of overwrite objects (with decoded key lists).",
    responses={
        200: {"description": "OK."},
        403: {"description": "Missing manage_roles.", "model": ErrorResponse},
        404: {"description": "Channel not found.", "model": ErrorResponse},
    },
)
def list_channel_overwrites(
    channel_id: int,
    channel: Channel = Depends(require_channel_permission("manage_roles")),
    db: Session = DbSession,
) -> List[ChannelOverwriteResponse]:
    rows = (
        db.execute(
            select(ChannelPermissionOverwrite).where(
                ChannelPermissionOverwrite.channel_id == channel_id
            )
        )
        .scalars()
        .all()
    )
    return [_to_response(db, ow) for ow in rows]


@router.put(
    "/channels/{channel_id}/permissions/{overwrite_id}",
    response_model=ChannelOverwriteResponse,
    summary="Create or update a channel permission overwrite",
    description=(
        "Upserts the allow/deny bitfields for a role (`type=role`) or member "
        "(`type=member`). Requires channel-level `manage_roles`; you cannot "
        "allow/deny a permission you don't yourself hold (owner/admin bypass)."
    ),
    response_description="The upserted overwrite.",
    responses={
        200: {"description": "Overwrite saved."},
        403: {"description": "Missing permission.", "model": ErrorResponse},
        404: {"description": "Channel/role/member not found.", "model": ErrorResponse},
        422: {"description": "Invalid permission bits.", "model": ErrorResponse},
    },
)
def upsert_channel_overwrite(
    channel_id: int,
    overwrite_id: int,
    payload: ChannelOverwriteUpsert,
    channel: Channel = Depends(require_channel_permission("manage_roles")),
    db: Session = DbSession,
) -> ChannelOverwriteResponse:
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

    # require_channel_permission only returns guild channels, so server_id is
    # always set here — check explicitly rather than `assert` (assertions are
    # stripped under `python -O`, which would let a None slip through).
    if channel.server_id is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Channel is not associated with a guild.",
        )
    server_id = channel.server_id

    # Privilege guard: cannot allow/deny bits you don't hold (owner/admin exempt).
    actor_base, is_owner, is_admin = permission_service.compute_base_permissions_detailed(
        db, server_id, settings.current_user_id
    )
    if not (is_owner or is_admin) and (allow | deny) & ~actor_base:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot grant or deny permissions you do not have.",
        )

    existing: Optional[ChannelPermissionOverwrite]
    if payload.type == "role":
        role = db.get(Role, overwrite_id)
        if role is None or role.server_id != server_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Role not found in this guild.",
            )
        existing = db.execute(
            select(ChannelPermissionOverwrite).where(
                ChannelPermissionOverwrite.channel_id == channel_id,
                ChannelPermissionOverwrite.role_id == overwrite_id,
            )
        ).scalar_one_or_none()
    else:  # member
        member = db.execute(
            select(ServerMember).where(
                ServerMember.server_id == server_id,
                ServerMember.user_id == overwrite_id,
            )
        ).scalar_one_or_none()
        if member is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Member not found in this guild.",
            )
        existing = db.execute(
            select(ChannelPermissionOverwrite).where(
                ChannelPermissionOverwrite.channel_id == channel_id,
                ChannelPermissionOverwrite.user_id == overwrite_id,
            )
        ).scalar_one_or_none()

    if existing is None:
        existing = ChannelPermissionOverwrite(
            channel_id=channel_id,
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
    "/channels/{channel_id}/permissions/{overwrite_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Delete a channel permission overwrite",
    description=(
        "Removes the overwrite for the role/member target. Idempotent (204 even "
        "when absent). `type` query param disambiguates role vs member."
    ),
    response_description="No content.",
    responses={
        204: {"description": "Deleted (or already absent)."},
        403: {"description": "Missing manage_roles.", "model": ErrorResponse},
        404: {"description": "Channel not found.", "model": ErrorResponse},
    },
)
def delete_channel_overwrite(
    channel_id: int,
    overwrite_id: int,
    overwrite_type: str = Query(
        ...,
        alias="type",
        pattern=r"^(role|member)$",
        description="`role` or `member` — disambiguates the target id.",
    ),
    channel: Channel = Depends(require_channel_permission("manage_roles")),
    db: Session = DbSession,
) -> None:
    query = select(ChannelPermissionOverwrite).where(
        ChannelPermissionOverwrite.channel_id == channel_id
    )
    if overwrite_type == "role":
        query = query.where(ChannelPermissionOverwrite.role_id == overwrite_id)
    else:
        query = query.where(ChannelPermissionOverwrite.user_id == overwrite_id)
    overwrite = db.execute(query).scalar_one_or_none()
    if overwrite is not None:
        db.delete(overwrite)
        db.commit()


@router.get(
    "/channels/{channel_id}/permissions/{user_id}",
    response_model=EffectivePermissionsResponse,
    summary="Get a member's effective channel-level permissions",
    description=(
        "Computes a member's effective permissions **in this channel** — server "
        "base perms, then the channel's @everyone / role / member overwrites, then "
        "implicit denials and the timeout clamp. `@me` accepted. Owner/admin → all."
    ),
    response_description="The effective permission bitfield + decoded keys.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Channel not found.", "model": ErrorResponse},
    },
)
def get_channel_member_permissions(
    channel_id: int, user_id: str, db: Session = DbSession
) -> EffectivePermissionsResponse:
    channel = db.get(Channel, channel_id)
    if channel is None or channel.deleted_at is not None or channel.server_id is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Channel not found."
        )
    target = resolve_user_id(user_id)
    # Load the member's roles once and share them across both computations
    # (compute_channel_permissions would otherwise re-query them internally).
    roles = permission_service.get_member_roles(db, channel.server_id, target)
    bits = permission_service.compute_channel_permissions(
        db, channel.server_id, channel_id, target, channel=channel, roles=roles
    )
    _, is_owner, is_admin = permission_service.compute_base_permissions_detailed(
        db, channel.server_id, target, roles=roles
    )
    return EffectivePermissionsResponse(
        bits=str(bits),
        permissions=permission_service.decode_bits(db, bits),
        is_owner=is_owner,
        is_admin=is_admin,
    )


@router.post(
    "/channels/{channel_id}/permissions/sync",
    response_model=List[ChannelOverwriteResponse],
    summary="Sync a channel's permissions with its category",
    description=(
        "Replaces ALL of the channel's permission overwrites with copies of its "
        "parent category's (copy-based sync). Requires channel-level `manage_roles` "
        "(owner/admin bypass). 404 if the channel isn't in a category."
    ),
    response_description="The channel's overwrites after syncing (a copy of the category's).",
    responses={
        200: {"description": "Synced."},
        403: {"description": "Missing manage_roles.", "model": ErrorResponse},
        404: {"description": "Channel not found / not in a category.", "model": ErrorResponse},
    },
)
def sync_channel_with_category(
    channel_id: int,
    channel: Channel = Depends(require_channel_permission("manage_roles")),
    db: Session = DbSession,
) -> List[ChannelOverwriteResponse]:
    if channel.category_id is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Channel is not in a category."
        )
    # Drop the channel's current overwrites in one statement, then copy the
    # category's onto it. The bulk Core DELETE executes immediately, so the
    # subsequent INSERTs (which reuse the same (channel_id, role_id/user_id)
    # keys) don't trip the unique constraint the way an ORM delete-then-insert
    # in a single flush would.
    db.execute(
        sa_delete(ChannelPermissionOverwrite).where(
            ChannelPermissionOverwrite.channel_id == channel_id
        )
    )
    for cat_ow in (
        db.execute(
            select(CategoryPermissionOverwrite).where(
                CategoryPermissionOverwrite.category_id == channel.category_id
            )
        )
        .scalars()
        .all()
    ):
        db.add(
            ChannelPermissionOverwrite(
                channel_id=channel_id,
                role_id=cat_ow.role_id,
                user_id=cat_ow.user_id,
                allow_bits=cat_ow.allow_bits,
                deny_bits=cat_ow.deny_bits,
            )
        )
    db.commit()
    rows = (
        db.execute(
            select(ChannelPermissionOverwrite).where(
                ChannelPermissionOverwrite.channel_id == channel_id
            )
        )
        .scalars()
        .all()
    )
    return [_to_response(db, ow) for ow in rows]
