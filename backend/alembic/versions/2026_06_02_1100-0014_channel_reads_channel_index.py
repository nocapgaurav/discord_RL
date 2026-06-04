"""Add ix_channel_reads_channel index on channel_reads.channel_id.

Revision ID: 0014_channel_reads_channel_index
Revises: 0013_guild_notif_suppress_flags
Create Date: 2026-06-02 11:00:00.000000

The channel_reads composite PK leads on user_id, so a join/probe on channel_id
alone (the unread_map outerjoin against channels) had no usable index. This
single-column index covers that probe as channel_reads grows. Guarded so it's a
no-op on fresh DBs (0001 create_all already built it from the model).
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0014_channel_reads_channel_index"
down_revision: Union[str, None] = "0013_guild_notif_suppress_flags"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_INDEX = "ix_channel_reads_channel"
_TABLE = "channel_reads"


def _index_exists(conn: sa.engine.Connection) -> bool:
    inspector = sa.inspect(conn)
    if _TABLE not in inspector.get_table_names():
        return True  # fresh DB without the table yet → treat as "nothing to do"
    return any(ix["name"] == _INDEX for ix in inspector.get_indexes(_TABLE))


def upgrade() -> None:
    conn = op.get_bind()
    if _index_exists(conn):
        return
    op.create_index(_INDEX, _TABLE, ["channel_id"])


def downgrade() -> None:
    conn = op.get_bind()
    inspector = sa.inspect(conn)
    if _TABLE not in inspector.get_table_names():
        return
    if any(ix["name"] == _INDEX for ix in inspector.get_indexes(_TABLE)):
        op.drop_index(_INDEX, table_name=_TABLE)
