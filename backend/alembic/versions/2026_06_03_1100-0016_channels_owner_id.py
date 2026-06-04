"""Add `owner_id` to `channels` (group-DM owner).

Revision ID: 0016_channels_owner_id
Revises: 0015_user_notes_friend_nickname
Create Date: 2026-06-03 11:00:00.000000

Additive nullable FK → users.user_id (ON DELETE SET NULL), holding the group-DM
owner (Discord's `owner_id`). NULL for 1:1 DMs and guild channels; set to the
creator on group-DM creation. Indexed for ownership lookups. Guarded so it's a
safe no-op on a DB that already has the column.
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0016_channels_owner_id"
down_revision: Union[str, None] = "0015_user_notes_friend_nickname"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(conn: sa.engine.Connection, table: str, column: str) -> bool:
    inspector = sa.inspect(conn)
    return any(col["name"] == column for col in inspector.get_columns(table))


def _index_exists(conn: sa.engine.Connection, table: str, index: str) -> bool:
    inspector = sa.inspect(conn)
    return any(ix["name"] == index for ix in inspector.get_indexes(table))


def upgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if not _column_exists(conn, "channels", "owner_id"):
        with op.batch_alter_table("channels") as batch_op:
            batch_op.add_column(
                sa.Column(
                    "owner_id",
                    sa.Integer(),
                    # SQLite batch mode requires a named constraint — an anonymous
                    # ForeignKey raises "Constraint must have a name".
                    sa.ForeignKey(
                        "users.user_id",
                        ondelete="SET NULL",
                        name="fk_channels_owner_id_users",
                    ),
                    nullable=True,
                )
            )
    if not _index_exists(conn, "channels", "ix_channels_owner_id"):
        op.create_index("ix_channels_owner_id", "channels", ["owner_id"])


def downgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if _index_exists(conn, "channels", "ix_channels_owner_id"):
        op.drop_index("ix_channels_owner_id", table_name="channels")
    if _column_exists(conn, "channels", "owner_id"):
        with op.batch_alter_table("channels") as batch_op:
            batch_op.drop_column("owner_id")
