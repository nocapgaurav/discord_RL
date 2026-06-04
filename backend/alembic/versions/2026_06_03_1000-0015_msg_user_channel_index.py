"""Add a composite index for the Mod View Server-Activity message query.

Revision ID: 0015_msg_user_channel_index
Revises: 0014_server_member_last_seen
Create Date: 2026-06-03 10:00:00.000000

The Mod View "Server Activity" drill-down (`GET /guilds/{id}/members/{uid}/messages`)
and the activity counts query `messages` with
`WHERE user_id=? AND channel_id IN(...) AND deleted_at IS NULL ORDER BY message_id DESC`.
The single-column `user_id` index seeks to the user's messages but then must
post-filter on channel + deleted_at and run a separate sort. A composite index on
`(user_id, channel_id, deleted_at, message_id)` lets the planner seek per
(user, channel) and read `message_id` in order — avoiding a full user-message scan
plus sort on a ~5 GB `messages` table.

Purely additive read-path index — no column / data change. Idempotent.
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0015_msg_user_channel_index"
down_revision: Union[str, None] = "0014_server_member_last_seen"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _index_exists(conn: sa.engine.Connection, table: str, index: str) -> bool:
    inspector = sa.inspect(conn)
    return any(ix["name"] == index for ix in inspector.get_indexes(table))


def upgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if not _index_exists(conn, "messages", "idx_msg_user_channel_active"):
        op.create_index(
            "idx_msg_user_channel_active",
            "messages",
            ["user_id", "channel_id", "deleted_at", "message_id"],
        )


def downgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if _index_exists(conn, "messages", "idx_msg_user_channel_active"):
        op.drop_index("idx_msg_user_channel_active", table_name="messages")
