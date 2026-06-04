"""Add sync_theme_across_devices and apply_theme_to_profiles to user_settings.

Revision ID: 0003_appearance_toggles
Revises: 0002_seed_lookups
Create Date: 2026-05-27 10:00:00.000000

Note: migration 0001 uses Base.metadata.create_all(), so on a fresh DB these
columns are already present.  This migration only applies the ADD COLUMN when
upgrading an older database that predates the model change.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0003_appearance_toggles"
down_revision = "0005_attachment_description"
branch_labels = None
depends_on = None


def _column_exists(conn: sa.engine.Connection, table: str, column: str) -> bool:
    """Return True if *column* exists in *table* (SQLite PRAGMA table_info)."""
    result = conn.execute(sa.text(f"PRAGMA table_info({table})"))
    return any(row[1] == column for row in result)


def upgrade() -> None:
    conn = op.get_bind()

    if not _column_exists(conn, "user_settings", "sync_theme_across_devices"):
        op.execute(
            sa.text(
                "ALTER TABLE user_settings "
                "ADD COLUMN sync_theme_across_devices INTEGER NOT NULL DEFAULT 1"
            )
        )

    if not _column_exists(conn, "user_settings", "apply_theme_to_profiles"):
        op.execute(
            sa.text(
                "ALTER TABLE user_settings "
                "ADD COLUMN apply_theme_to_profiles INTEGER NOT NULL DEFAULT 0"
            )
        )


def downgrade() -> None:
    conn = op.get_bind()

    if _column_exists(conn, "user_settings", "sync_theme_across_devices"):
        op.execute(
            sa.text("ALTER TABLE user_settings DROP COLUMN sync_theme_across_devices")
        )

    if _column_exists(conn, "user_settings", "apply_theme_to_profiles"):
        op.execute(
            sa.text("ALTER TABLE user_settings DROP COLUMN apply_theme_to_profiles")
        )
