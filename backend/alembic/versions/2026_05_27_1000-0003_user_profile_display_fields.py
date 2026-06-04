"""Add show_legacy_badge and server_tag_guild_id to user_profile.

Revision ID: 0003_user_profile_display_fields
Revises: 0004_theme_ash_value
Create Date: 2026-05-27 10:00:00.000000

Note: migration 0001 uses Base.metadata.create_all(), so on a fresh DB these
columns and the supporting index are already present (they exist on the live
UserProfile model). This migration guards every step so it remains a safe
no-op on fresh DBs while still upgrading older databases that predate the
model change.
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0003_user_profile_display_fields"
down_revision: Union[str, None] = "0004_theme_ash_value"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(conn: sa.engine.Connection, table: str, column: str) -> bool:
    """Return True if *column* exists in *table* (SQLite PRAGMA table_info)."""
    result = conn.execute(sa.text(f"PRAGMA table_info({table})"))
    return any(row[1] == column for row in result)


def _index_exists(conn: sa.engine.Connection, table: str, index: str) -> bool:
    """Return True if *index* exists on *table* (SQLite PRAGMA index_list)."""
    result = conn.execute(sa.text(f"PRAGMA index_list({table})"))
    return any(row[1] == index for row in result)


def upgrade() -> None:
    conn = op.get_bind()

    if not _column_exists(conn, "user_profile", "show_legacy_badge"):
        op.add_column(
            "user_profile",
            sa.Column("show_legacy_badge", sa.Integer(), nullable=False, server_default="1"),
        )

    if not _column_exists(conn, "user_profile", "server_tag_guild_id"):
        op.add_column(
            "user_profile",
            sa.Column("server_tag_guild_id", sa.Integer(), nullable=True),
        )

    if not _index_exists(conn, "user_profile", "ix_user_profile_server_tag_guild_id"):
        op.create_index(
            "ix_user_profile_server_tag_guild_id", "user_profile", ["server_tag_guild_id"]
        )


def downgrade() -> None:
    conn = op.get_bind()

    if _index_exists(conn, "user_profile", "ix_user_profile_server_tag_guild_id"):
        op.drop_index("ix_user_profile_server_tag_guild_id", table_name="user_profile")

    if _column_exists(conn, "user_profile", "server_tag_guild_id"):
        op.drop_column("user_profile", "server_tag_guild_id")

    if _column_exists(conn, "user_profile", "show_legacy_badge"):
        op.drop_column("user_profile", "show_legacy_badge")
