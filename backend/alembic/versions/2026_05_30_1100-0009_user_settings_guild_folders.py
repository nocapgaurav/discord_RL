"""Add user_settings.guild_folders column.

Revision ID: 0009_user_settings_guild_folders
Revises: 0008_server_member_communication_disabled
Create Date: 2026-05-30 11:00:00.000000

Persists the user's server-rail arrangement (drag-to-reorder + drag-to-create-
folder) as a JSON-encoded ordered list on the existing `user_settings` row.
The column is null until the user first opens the rail, at which point the
GET handler lazy-initialises it from current guild memberships.
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0009_user_settings_guild_folders"
down_revision: Union[str, None] = "0008_server_member_communication_disabled"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(conn: sa.engine.Connection, table: str, column: str) -> bool:
    inspector = sa.inspect(conn)
    return any(c["name"] == column for c in inspector.get_columns(table))


def upgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if _column_exists(conn, "user_settings", "guild_folders"):
        return
    op.add_column(
        "user_settings",
        sa.Column("guild_folders", sa.Text, nullable=True),
    )


def downgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if not _column_exists(conn, "user_settings", "guild_folders"):
        return
    op.drop_column("user_settings", "guild_folders")
