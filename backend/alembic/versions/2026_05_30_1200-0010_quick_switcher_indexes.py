"""Add Quick Switcher search indexes.

Revision ID: 0010_quick_switcher_indexes
Revises: 0009_user_settings_guild_folders
Create Date: 2026-05-30 12:00:00.000000

Purely additive read-path indexes for the Quick Switcher (⌘-K) search. No
column / data changes — safe for any feature already reading these tables:

- `ix_channel_reads_user_updated` on `channel_reads (user_id, updated_at)` —
  serves the default-view "Previous Channels" / "Mentions" sections that order
  the current user's read rows by `updated_at DESC`.
- `ix_channels_server_type_last_msg` on `channels (server_id, type,
  last_message_id)` — serves the channel-search filter + `last_message_id`
  ordering on the (potentially large) channels table.
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0010_quick_switcher_indexes"
down_revision: Union[str, None] = "0009_user_settings_guild_folders"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _index_exists(conn: sa.engine.Connection, table: str, index: str) -> bool:
    inspector = sa.inspect(conn)
    return any(ix["name"] == index for ix in inspector.get_indexes(table))


def upgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if not _index_exists(conn, "channel_reads", "ix_channel_reads_user_updated"):
        op.create_index(
            "ix_channel_reads_user_updated",
            "channel_reads",
            ["user_id", "updated_at"],
        )
    if not _index_exists(conn, "channels", "ix_channels_server_type_last_msg"):
        op.create_index(
            "ix_channels_server_type_last_msg",
            "channels",
            ["server_id", "type", "last_message_id"],
        )


def downgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if _index_exists(conn, "channels", "ix_channels_server_type_last_msg"):
        op.drop_index("ix_channels_server_type_last_msg", table_name="channels")
    if _index_exists(conn, "channel_reads", "ix_channel_reads_user_updated"):
        op.drop_index("ix_channel_reads_user_updated", table_name="channel_reads")
