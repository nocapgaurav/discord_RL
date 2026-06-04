"""Add communication_disabled_until column to server_members (timeouts).

Revision ID: 0008_server_member_communication_disabled
Revises: 0007_channel_default_auto_archive
Create Date: 2026-05-29 17:00:00.000000

Backs the /timeout slash command. NULL means no active timeout; when set + in
the future, the composer disables Send for that member and the member list
shows a clock badge next to their name. Stored UTC; the frontend renders in
local time.

Note: migration 0001 uses `Base.metadata.create_all()` so fresh DBs already
include the new column from the model. On older DBs this migration adds it.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0008_server_member_communication_disabled"
down_revision = "0007_channel_default_auto_archive"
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
    if not _has_column(conn, "server_members", "communication_disabled_until"):
        op.add_column(
            "server_members",
            sa.Column("communication_disabled_until", sa.DateTime(), nullable=True),
        )


def downgrade() -> None:
    conn = op.get_bind()
    if _has_column(conn, "server_members", "communication_disabled_until"):
        with op.batch_alter_table("server_members") as batch_op:
            batch_op.drop_column("communication_disabled_until")
