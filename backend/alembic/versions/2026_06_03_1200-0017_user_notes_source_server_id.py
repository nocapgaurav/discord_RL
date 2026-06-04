"""Add `source_server_id` to `user_notes` (friend-nickname source server).

Revision ID: 0017_user_notes_source_server_id
Revises: 0016_channels_owner_id
Create Date: 2026-06-03 12:00:00.000000

Additive nullable FK on the existing per-(author, target) `user_notes` row,
recording which server the current user first set a friend nickname from
("first-set-wins"). The DM header's "AKA <real name>" tooltip names that server.
NULL when no nickname was set, or the source server was deleted (SET NULL).
Idempotent — guarded so it's a safe no-op on a DB that already has the column.
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0017_user_notes_source_server_id"
down_revision: Union[str, None] = "0016_channels_owner_id"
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
    if not _column_exists(conn, "user_notes", "source_server_id"):
        with op.batch_alter_table("user_notes") as batch_op:
            batch_op.add_column(
                sa.Column(
                    "source_server_id",
                    sa.Integer(),
                    # SQLite batch mode requires a named constraint — an anonymous
                    # ForeignKey raises "Constraint must have a name".
                    sa.ForeignKey(
                        "servers.server_id",
                        ondelete="SET NULL",
                        name="fk_user_notes_source_server_id_servers",
                    ),
                    nullable=True,
                )
            )
    if not _index_exists(conn, "user_notes", "ix_user_notes_source_server_id"):
        op.create_index(
            "ix_user_notes_source_server_id", "user_notes", ["source_server_id"]
        )


def downgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if _index_exists(conn, "user_notes", "ix_user_notes_source_server_id"):
        op.drop_index("ix_user_notes_source_server_id", table_name="user_notes")
    if _column_exists(conn, "user_notes", "source_server_id"):
        with op.batch_alter_table("user_notes") as batch_op:
            batch_op.drop_column("source_server_id")
