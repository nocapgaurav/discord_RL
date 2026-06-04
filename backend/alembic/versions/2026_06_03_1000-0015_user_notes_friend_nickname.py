"""Add `nickname` to `user_notes` (private "Add Friend Nickname").

Revision ID: 0015_user_notes_friend_nickname
Revises: 0015_message_group_name_change
Create Date: 2026-06-03 10:00:00.000000

Additive nullable column on the existing per-(author, target) `user_notes`
row, holding the current user's private friend nickname for another user
(Discord's "Add Friend Nickname", visible only to the author). NULL until set.
Idempotent — guarded so it's a safe no-op on a DB that already has the column.
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0015_user_notes_friend_nickname"
# Re-parented onto PR #40's migration head (0017_permission_badge_checks_member_index)
# to linearise the chain after the main merge — both branch chains forked off
# 0015_message_group_name_change, creating a dual head. This keeps a single
# linear history (no merge revision). Only this branch-owned migration's
# down_revision is changed; PR #40's migrations are untouched.
down_revision: Union[str, None] = "0017_permission_badge_checks_member_index"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(conn: sa.engine.Connection, table: str, column: str) -> bool:
    inspector = sa.inspect(conn)
    return any(col["name"] == column for col in inspector.get_columns(table))


def upgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if not _column_exists(conn, "user_notes", "nickname"):
        with op.batch_alter_table("user_notes") as batch_op:
            batch_op.add_column(
                sa.Column("nickname", sa.String(length=32), nullable=True)
            )


def downgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if _column_exists(conn, "user_notes", "nickname"):
        with op.batch_alter_table("user_notes") as batch_op:
            batch_op.drop_column("nickname")
