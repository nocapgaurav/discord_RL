"""Add closed_at column to channel_members for closable DMs.

Revision ID: 0006_channel_member_closed_at
Revises: 0005_index_friends_updated_at
Create Date: 2026-05-28 12:00:00.000000

Lets a user "close" a DM from the sidebar without losing message history.
`GET /users/@me/channels` filters out memberships with `closed_at IS NOT NULL`
for the current user; the other participant's view is unaffected. Re-opens
on a new incoming message by clearing the column.

Note: migration 0001 uses `Base.metadata.create_all()` so fresh DBs already
include the new column from the model. On older DBs this migration adds it.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0006_channel_member_closed_at"
down_revision = "0005_index_friends_updated_at"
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
    if not _has_column(conn, "channel_members", "closed_at"):
        op.add_column(
            "channel_members",
            sa.Column("closed_at", sa.DateTime(), nullable=True),
        )


def downgrade() -> None:
    conn = op.get_bind()
    if _has_column(conn, "channel_members", "closed_at"):
        with op.batch_alter_table("channel_members") as batch_op:
            batch_op.drop_column("closed_at")
