"""Add is_likely_spam column to channels for the DM spam tray.

Revision ID: 0007_channel_is_likely_spam
Revises: 0007_accessibility_colour_motion_audio
Create Date: 2026-05-29 10:00:00.000000

Backs the Content & Social → "Direct Message spam" filter setting. A DM
channel flagged here is routed into the sidebar's "Spam" tray, gated by the
user's `dm_spam_filter` preference (Filter all / Filter from non-friends /
Do not filter). The flag is symmetric per conversation (both participants
see the channel the same way), matches real Discord's per-conversation
classifier, and defaults to false so existing rows keep their current
classification.

Note: migration 0001 uses `Base.metadata.create_all()` so fresh DBs already
include the new column from the model. On older DBs this migration adds it.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0007_channel_is_likely_spam"
down_revision = "0007_accessibility_colour_motion_audio"
branch_labels = None
depends_on = None


def _has_column(conn: sa.engine.Connection, table: str, column: str) -> bool:
    row = conn.execute(
        sa.text(f"SELECT 1 FROM pragma_table_info('{table}') WHERE name = :n"),
        {"n": column},
    ).fetchone()
    return row is not None


def upgrade() -> None:
    conn = op.get_bind()
    if not _has_column(conn, "channels", "is_likely_spam"):
        op.add_column(
            "channels",
            sa.Column(
                "is_likely_spam",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),
        )


def downgrade() -> None:
    conn = op.get_bind()
    if _has_column(conn, "channels", "is_likely_spam"):
        with op.batch_alter_table("channels") as batch_op:
            batch_op.drop_column("is_likely_spam")
