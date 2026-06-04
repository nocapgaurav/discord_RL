"""Role-based access control: permissions, roles, role-permissions, user-roles."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class Permission(Base):
    """The 50-entry permission catalog seeded by ``0002_seed_lookups``."""

    __tablename__ = "permissions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    key: Mapped[str] = mapped_column(String(64), nullable=False, unique=True)
    category: Mapped[str] = mapped_column(String(16), nullable=False)
    bit_position: Mapped[int] = mapped_column(Integer, nullable=False, unique=True)
    description: Mapped[Optional[str]] = mapped_column(Text)
    # Discord's official display label (e.g. "Kick, Approve, and Reject Members").
    # Falls back to the title-cased key when null.
    label: Mapped[Optional[str]] = mapped_column(String(64))
    # Dangerous "Elevated" perms (shield badge) + mod-tier "Moderator" perms —
    # surfaced as badges in the Mod View → Mod Permissions page.
    elevated: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    moderator: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))

    __table_args__ = (
        CheckConstraint(
            "category IN ('general','membership','text','voice','stage','apps','events','advanced')",
            name="permissions_category_check",
        ),
        CheckConstraint("elevated IN (0, 1)", name="permissions_elevated_bool"),
        CheckConstraint("moderator IN (0, 1)", name="permissions_moderator_bool"),
    )


class Role(Base):
    __tablename__ = "roles"

    role_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    color: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    position: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    icon_url: Mapped[Optional[str]] = mapped_column(Text)
    unicode_emoji: Mapped[Optional[str]] = mapped_column(String(16))
    is_default: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    hoist: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    mentionable: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    permissions_bits: Mapped[str] = mapped_column(String(32), nullable=False, server_default=text("'0'"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (
        UniqueConstraint("server_id", "name", name="uniq_role_per_server"),
        # Member-list grouping sorts/filters roles within a guild by position
        # and hoist (highest colored role, highest hoisted role). This composite
        # covers both the ORDER BY position and the hoist filter per guild.
        Index("idx_roles_server_position", "server_id", "position"),
        Index("idx_roles_server_hoist", "server_id", "hoist"),
    )


class RolePermission(Base):
    __tablename__ = "role_permissions"

    role_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("roles.role_id", ondelete="CASCADE"), primary_key=True
    )
    permission_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("permissions.id", ondelete="CASCADE"), primary_key=True
    )
    granted: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))


class UserRole(Base):
    __tablename__ = "user_roles"

    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )
    role_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("roles.role_id", ondelete="CASCADE"), primary_key=True, index=True
    )
    server_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("servers.server_id", ondelete="CASCADE"), nullable=False
    )
    assigned_at: Mapped[datetime] = mapped_column(
        DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP")
    )

    __table_args__ = (Index("idx_user_roles_server", "server_id", "user_id"),)
