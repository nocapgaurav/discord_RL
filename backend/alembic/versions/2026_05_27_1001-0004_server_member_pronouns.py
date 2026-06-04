"""Add pronouns column to server_members.

Revision ID: 0004_server_member_pronouns
Revises: 0003_user_profile_display_fields
Create Date: 2026-05-27 11:00:00.000000

Note: migration 0001 uses Base.metadata.create_all(), so on a fresh DB this
column is already present (it exists on the live ServerMember model). This
migration guards the add_column so it remains a safe no-op on fresh DBs while
still upgrading older databases that predate the model change.
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0004_server_member_pronouns"
down_revision: Union[str, None] = "0003_user_profile_display_fields"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(conn: sa.engine.Connection, table: str, column: str) -> bool:
    """Return True if *column* exists in *table* (SQLite PRAGMA table_info)."""
    result = conn.execute(sa.text(f"PRAGMA table_info({table})"))
    return any(row[1] == column for row in result)


def upgrade() -> None:
    conn = op.get_bind()
    if not _column_exists(conn, "server_members", "pronouns"):
        op.add_column(
            "server_members",
            sa.Column("pronouns", sa.String(40), nullable=True),
        )


def downgrade() -> None:
    conn = op.get_bind()
    if _column_exists(conn, "server_members", "pronouns"):
        op.drop_column("server_members", "pronouns")
