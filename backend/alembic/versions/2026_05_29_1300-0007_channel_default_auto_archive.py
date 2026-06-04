"""Add default_auto_archive_minutes column to channels (Hide After Inactivity).

Revision ID: 0007_channel_default_auto_archive
Revises: 0008_attachment_maturity_flags
Create Date: 2026-05-29 13:00:00.000000

Backs the channel-settings "Hide After Inactivity" dropdown. Stored in minutes
so the dropdown's 60 / 1440 / 4320 / 10080 values map 1:1 onto the column.
Default 4320 (3 Days) matches Discord's web client default.

Note: migration 0001 uses `Base.metadata.create_all()` so fresh DBs already
include the new column from the model. On older DBs this migration adds it.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0007_channel_default_auto_archive"
down_revision = "0008_attachment_maturity_flags"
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
    if not _has_column(conn, "channels", "default_auto_archive_minutes"):
        op.add_column(
            "channels",
            sa.Column(
                "default_auto_archive_minutes",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("4320"),
            ),
        )


def downgrade() -> None:
    conn = op.get_bind()
    if _has_column(conn, "channels", "default_auto_archive_minutes"):
        with op.batch_alter_table("channels") as batch_op:
            batch_op.drop_column("default_auto_archive_minutes")
