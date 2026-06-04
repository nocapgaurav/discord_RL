"""Add a sparse index for the Inbox › Mentions @everyone lookup.

Revision ID: 0013_msg_mentions_everyone_index
Revises: 0012_mention_dismissals
Create Date: 2026-06-01 14:00:00.000000

`GET /users/@me/inbox/mentions` resolves `@everyone` broadcasts via
`SELECT message_id FROM messages WHERE mentions_everyone = 1`. On a fully-seeded
~5 GB `messages` table that is a full scan returning only the handful of
broadcast rows. A SQLite partial index (`WHERE mentions_everyone = 1`) indexes
just those rows so the lookup stays O(broadcasts).

Purely additive read-path index — no column / data change. Idempotent.
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0013_msg_mentions_everyone_index"
down_revision: Union[str, None] = "0012_mention_dismissals"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _index_exists(conn: sa.engine.Connection, table: str, index: str) -> bool:
    inspector = sa.inspect(conn)
    return any(ix["name"] == index for ix in inspector.get_indexes(table))


def upgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if not _index_exists(conn, "messages", "idx_msg_mentions_everyone"):
        op.create_index(
            "idx_msg_mentions_everyone",
            "messages",
            ["message_id"],
            sqlite_where=sa.text("mentions_everyone = 1"),
        )


def downgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if _index_exists(conn, "messages", "idx_msg_mentions_everyone"):
        op.drop_index("idx_msg_mentions_everyone", table_name="messages")
