"""Add indexes for the message-feed hydration hot paths.

Revision ID: 0004_messaging_indexes
Revises: 0003_thread_starter_message
Create Date: 2026-05-27 16:00:00.000000

Indexes (each IN-query runs once per message-feed page; without these they are
full scans of growing tables):
  - polls.message_id            (serializer poll lookup)
  - thread_metadata.starter_message_id  (serializer thread lookup)
  - messages (channel_id, deleted_at, message_id)  (active-feed filter + sort)
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0004_messaging_indexes"
down_revision: Union[str, None] = "0003_thread_starter_message"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


_INDEXES = [
    ("ix_polls_message_id", "polls", ["message_id"]),
    ("ix_thread_metadata_starter_message_id", "thread_metadata", ["starter_message_id"]),
    ("idx_msg_channel_active", "messages", ["channel_id", "deleted_at", "message_id"]),
]


def _existing(bind: sa.engine.Connection, table: str) -> set[str]:
    return {i["name"] for i in sa.inspect(bind).get_indexes(table)}


def upgrade() -> None:
    # create_all (migration 0001) already builds these from the models on a fresh
    # DB, so only create what's missing (older 0003 databases).
    bind = op.get_bind()
    for name, table, cols in _INDEXES:
        if name not in _existing(bind, table):
            op.create_index(name, table, cols)


def downgrade() -> None:
    bind = op.get_bind()
    for name, table, _cols in _INDEXES:
        if name in _existing(bind, table):
            op.drop_index(name, table_name=table)
