"""Add server_members.last_seen_at for the Members "Prune" inactivity threshold.

Revision ID: 0014_server_member_last_seen
Revises: 0015_browse_channels
Create Date: 2026-06-02 10:00:00.000000
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0014_server_member_last_seen"
# Re-parented onto main's migration head (0015_message_group_name_change) during the
# members↔main merge to linearize the two divergent chains — both previously
# forked off 0015_browse_channels. Never a merge revision.
down_revision: Union[str, None] = "0015_message_group_name_change"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_column(bind: sa.engine.Connection, table: str, column: str) -> bool:
    return column in {c["name"] for c in sa.inspect(bind).get_columns(table)}


def upgrade() -> None:
    # Fresh databases are built model-first via create_all (column already
    # present); only add it for pre-existing 0013 databases.
    bind = op.get_bind()
    if not _has_column(bind, "server_members", "last_seen_at"):
        with op.batch_alter_table("server_members") as batch:
            batch.add_column(sa.Column("last_seen_at", sa.DateTime(), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    if _has_column(bind, "server_members", "last_seen_at"):
        with op.batch_alter_table("server_members") as batch:
            batch.drop_column("last_seen_at")
