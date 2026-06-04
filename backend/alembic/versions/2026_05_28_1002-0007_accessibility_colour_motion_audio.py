"""Add colour/contrast, reduced-motion, and audio/screen-reader columns to user_settings.

Revision ID: 0007_accessibility_colour_motion_audio
Revises: 0006_visual_density
Create Date: 2026-05-28 10:02:00.000000

Note: migration 0001 uses Base.metadata.create_all(), so on a fresh DB these
columns are already present.  This migration only applies ADD COLUMN when
upgrading an older database that predates the model change.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0007_accessibility_colour_motion_audio"
down_revision = "0006_visual_density"
branch_labels = None
depends_on = None

_NEW_COLUMNS = [
    ("saturation",                "INTEGER NOT NULL DEFAULT 100"),
    ("saturation_custom_colours", "INTEGER NOT NULL DEFAULT 1"),
    ("high_contrast",             "INTEGER NOT NULL DEFAULT 0"),
    ("role_colours",              "VARCHAR(16) NOT NULL DEFAULT 'names'"),
    ("onoff_indicators",          "INTEGER NOT NULL DEFAULT 0"),
    ("reduced_motion",            "INTEGER NOT NULL DEFAULT 0"),
    ("sync_reduced_motion",       "INTEGER NOT NULL DEFAULT 1"),
    ("play_gifs",                 "INTEGER NOT NULL DEFAULT 1"),
    ("play_animated_emojis",      "INTEGER NOT NULL DEFAULT 1"),
    ("sticker_animations",        "VARCHAR(16) NOT NULL DEFAULT 'always'"),
    ("tts_rate",                  "INTEGER NOT NULL DEFAULT 5"),
    ("show_image_descriptions",   "INTEGER NOT NULL DEFAULT 0"),
    ("legacy_chat_input",         "INTEGER NOT NULL DEFAULT 0"),
]


def _column_exists(conn: sa.engine.Connection, table: str, column: str) -> bool:
    result = conn.execute(sa.text(f"PRAGMA table_info({table})"))
    return any(row[1] == column for row in result)


def upgrade() -> None:
    conn = op.get_bind()
    for col, definition in _NEW_COLUMNS:
        if not _column_exists(conn, "user_settings", col):
            op.execute(
                sa.text(f"ALTER TABLE user_settings ADD COLUMN {col} {definition}")
            )


def downgrade() -> None:
    conn = op.get_bind()
    for col, _ in _NEW_COLUMNS:
        if _column_exists(conn, "user_settings", col):
            op.execute(sa.text(f"ALTER TABLE user_settings DROP COLUMN {col}"))
