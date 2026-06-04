"""Add banner_swatch_index and private_profile columns to servers.

Revision ID: 0005_server_profile_prefs
Revises: 0004_theme_ash_value
Create Date: 2026-05-28 10:00:00.000000

Note: migration 0001 uses Base.metadata.create_all(), so on a fresh DB these
columns are already present.  This migration only applies the ADD COLUMN when
upgrading an older database that predates the model change.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy import inspect

revision = "0005_server_profile_prefs"
down_revision = "0006_channel_member_closed_at"
branch_labels = None
depends_on = None


def _column_exists(conn: sa.engine.Connection, table: str, column: str) -> bool:
    """Return True if *column* exists in *table*.

    Uses SQLAlchemy's database-agnostic inspect() API instead of a
    SQLite-specific PRAGMA, eliminating the f-string injection surface.
    """
    try:
        cols = inspect(conn).get_columns(table)
        return any(c["name"] == column for c in cols)
    except Exception:
        return False


def upgrade() -> None:
    conn = op.get_bind()

    if not _column_exists(conn, "servers", "banner_swatch_index"):
        op.execute(
            sa.text(
                "ALTER TABLE servers "
                "ADD COLUMN banner_swatch_index INTEGER NOT NULL DEFAULT 0 "
                "CHECK (banner_swatch_index >= 0 AND banner_swatch_index <= 9)"
            )
        )

    if not _column_exists(conn, "servers", "private_profile"):
        op.execute(
            sa.text(
                "ALTER TABLE servers "
                "ADD COLUMN private_profile INTEGER NOT NULL DEFAULT 1 "
                "CHECK (private_profile IN (0, 1))"
            )
        )


def downgrade() -> None:
    conn = op.get_bind()

    if _column_exists(conn, "servers", "banner_swatch_index"):
        op.execute(sa.text("ALTER TABLE servers DROP COLUMN banner_swatch_index"))

    if _column_exists(conn, "servers", "private_profile"):
        op.execute(sa.text("ALTER TABLE servers DROP COLUMN private_profile"))
