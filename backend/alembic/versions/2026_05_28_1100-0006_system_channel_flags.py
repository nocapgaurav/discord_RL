"""Add system_channel_flags column to servers.

Revision ID: 0006_system_channel_flags
Revises: 0005_attachment_description
Create Date: 2026-05-28 11:00:00.000000

Note: migration 0001 uses Base.metadata.create_all(), so on a fresh DB this
column is already present. This migration only applies the ADD COLUMN when
upgrading an older database that predates the model change.

Discord's `system_channel_flags` is a 6-bit bitfield (max value 63) — each set
bit suppresses a category of system message in the configured system channel.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy import inspect

revision = "0006_system_channel_flags"
down_revision = "0005_server_profile_prefs"
branch_labels = None
depends_on = None


def _column_exists(conn: sa.engine.Connection, table: str, column: str) -> bool:
    """Return True if *column* exists in *table* (database-agnostic)."""
    try:
        cols = inspect(conn).get_columns(table)
        return any(c["name"] == column for c in cols)
    except Exception:
        return False


def upgrade() -> None:
    conn = op.get_bind()

    if not _column_exists(conn, "servers", "system_channel_flags"):
        op.execute(
            sa.text(
                "ALTER TABLE servers "
                "ADD COLUMN system_channel_flags INTEGER NOT NULL DEFAULT 0 "
                "CHECK (system_channel_flags >= 0 AND system_channel_flags <= 63)"
            )
        )


def downgrade() -> None:
    conn = op.get_bind()

    if _column_exists(conn, "servers", "system_channel_flags"):
        op.execute(sa.text("ALTER TABLE servers DROP COLUMN system_channel_flags"))
