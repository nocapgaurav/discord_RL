"""Shared FastAPI dependencies."""

from __future__ import annotations

from collections.abc import Callable, Generator

from fastapi import Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.db.session import SessionLocal
from app.models.channels import Channel
from app.models.rbac import Role
from app.models.servers import Server, ServerMember
from app.services import permission_service


def get_db() -> Generator[Session, None, None]:
    """Yield a database session for the request scope."""

    session: Session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


DbSession = Depends(get_db)


def resolve_user_id(value: str) -> int:
    """Resolve a ``{user_id}`` path segment.

    Accepts an integer or the literal ``@me`` alias which maps to
    ``settings.current_user_id`` (single-user instance, no auth flow).
    """

    if value == "@me":
        return settings.current_user_id
    try:
        return int(value)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid user id '{value}'. Expected an integer or '@me'.",
        ) from exc


def current_user_id() -> int:
    """Return the active single-user id."""

    return settings.current_user_id


# ── Permission guards ─────────────────────────────────────────────────────────
# All guards resolve the active user from ``settings.current_user_id`` (no auth
# flow). Existence (404) is always checked before permission (403); owner and
# ADMINISTRATOR bypass is folded into ``permission_service``. See
# ``docs/PERMISSIONS.md`` for the enforcement contract.


def get_current_member(guild_id: int, db: Session = DbSession) -> ServerMember:
    """The current user's membership row for ``guild_id`` (404 if not a member)."""
    member = db.execute(
        select(ServerMember).where(
            ServerMember.server_id == guild_id,
            ServerMember.user_id == settings.current_user_id,
        )
    ).scalar_one_or_none()
    if member is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="You are not a member of this guild.",
        )
    return member


CurrentMember = Depends(get_current_member)


def require_guild_permission(key: str) -> Callable[..., Server]:
    """Dependency factory: 403 unless the current user has guild-level ``key``
    (owner/admin bypass). Returns the loaded ``Server`` for handler reuse."""

    def _dep(guild_id: int, db: Session = DbSession) -> Server:
        guild = db.get(Server, guild_id)
        if guild is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Guild not found."
            )
        if not permission_service.has_guild_permission(
            db, guild_id, settings.current_user_id, key
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Missing permission: {key}.",
            )
        return guild

    return _dep


def require_channel_permission(key: str) -> Callable[..., Channel]:
    """Dependency factory: 403 unless the current user has channel-level ``key``
    in the channel (owner/admin bypass). Returns the loaded ``Channel``."""

    def _dep(channel_id: int, db: Session = DbSession) -> Channel:
        channel = db.get(Channel, channel_id)
        if channel is None or channel.deleted_at is not None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND, detail="Channel not found."
            )
        if channel.server_id is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not a guild channel.",
            )
        if not permission_service.has_channel_permission(
            db, channel.server_id, channel_id, settings.current_user_id, key
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Missing permission: {key}.",
            )
        return channel

    return _dep


def assert_can_manage_member(db: Session, guild_id: int, target_user_id: int) -> None:
    """Raise 403 unless the current user out-ranks ``target`` (role hierarchy)."""
    if not permission_service.can_manage_target(
        db, guild_id, settings.current_user_id, target_user_id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot manage this member (role hierarchy).",
        )


def assert_can_manage_role(db: Session, guild_id: int, role: Role) -> None:
    """Raise 403 unless the current user out-ranks ``role`` (can edit/move/assign it)."""
    if not permission_service.can_manage_role_position(
        db, guild_id, settings.current_user_id, role
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot manage a role at or above your highest role.",
        )


def assert_can_grant_bits(
    db: Session, guild_id: int, new_bits: int, old_bits: int = 0
) -> None:
    """Raise 403 if the current user would grant/revoke a bit they don't hold.
    Only the *changed* bits are checked, so re-saving an unchanged role is fine."""
    base, is_owner, is_admin = permission_service.compute_base_permissions_detailed(
        db, guild_id, settings.current_user_id
    )
    if is_owner or is_admin:
        return
    if (new_bits ^ old_bits) & ~base:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot grant permissions you do not have.",
        )
