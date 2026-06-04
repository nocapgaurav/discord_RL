"""Add ui_density, chat_display, message_group_spacing to user_settings.

Revision ID: 0006_visual_density
Revises: 0005_accessibility_toggles
Create Date: 2026-05-28 10:01:00.000000

Note: migration 0001 uses Base.metadata.create_all(), so on a fresh DB these
columns are already present. This migration only applies ADD COLUMN when
upgrading an older database that predates the model change.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0006_visual_density"
down_revision = "0005_accessibility_toggles"
branch_labels = None
depends_on = None


def _column_exists(conn: sa.engine.Connection, table: str, column: str) -> bool:
    result = conn.execute(sa.text(f"PRAGMA table_info({table})"))
    return any(row[1] == column for row in result)


def upgrade() -> None:
    conn = op.get_bind()

    if not _column_exists(conn, "user_settings", "ui_density"):
        op.execute(
            sa.text(
                "ALTER TABLE user_settings "
                "ADD COLUMN ui_density VARCHAR(16) NOT NULL DEFAULT 'default'"
            )
        )

    if not _column_exists(conn, "user_settings", "chat_display"):
        op.execute(
            sa.text(
                "ALTER TABLE user_settings "
                "ADD COLUMN chat_display VARCHAR(16) NOT NULL DEFAULT 'default'"
            )
        )

    if not _column_exists(conn, "user_settings", "message_group_spacing"):
        op.execute(
            sa.text(
                "ALTER TABLE user_settings "
                "ADD COLUMN message_group_spacing INTEGER NOT NULL DEFAULT 16"
            )
        )


def downgrade() -> None:
    conn = op.get_bind()

    for col in ("ui_density", "chat_display", "message_group_spacing"):
        if _column_exists(conn, "user_settings", col):
            op.execute(sa.text(f"ALTER TABLE user_settings DROP COLUMN {col}"))
