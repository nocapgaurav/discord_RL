"""Add underline_links and display_name_styles to user_settings.

Revision ID: 0005_accessibility_toggles
Revises: 0005_channel_notification_settings
Create Date: 2026-05-28 10:00:00.000000

Note: migration 0001 uses Base.metadata.create_all(), so on a fresh DB these
columns are already present.  This migration only applies the ADD COLUMN when
upgrading an older database that predates the model change.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0005_accessibility_toggles"
down_revision = "0005_channel_notification_settings"
branch_labels = None
depends_on = None


def _column_exists(conn: sa.engine.Connection, table: str, column: str) -> bool:
    result = conn.execute(sa.text(f"PRAGMA table_info({table})"))
    return any(row[1] == column for row in result)


def upgrade() -> None:
    conn = op.get_bind()

    if not _column_exists(conn, "user_settings", "underline_links"):
        op.execute(
            sa.text(
                "ALTER TABLE user_settings "
                "ADD COLUMN underline_links INTEGER NOT NULL DEFAULT 0"
            )
        )

    if not _column_exists(conn, "user_settings", "display_name_styles"):
        op.execute(
            sa.text(
                "ALTER TABLE user_settings "
                "ADD COLUMN display_name_styles INTEGER NOT NULL DEFAULT 1"
            )
        )


def downgrade() -> None:
    conn = op.get_bind()

    if _column_exists(conn, "user_settings", "underline_links"):
        op.execute(sa.text("ALTER TABLE user_settings DROP COLUMN underline_links"))

    if _column_exists(conn, "user_settings", "display_name_styles"):
        op.execute(sa.text("ALTER TABLE user_settings DROP COLUMN display_name_styles"))
