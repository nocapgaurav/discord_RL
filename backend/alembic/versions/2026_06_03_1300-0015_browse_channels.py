"""Browse Channels: hidden flag on channel_notification_settings + user_category_follows.

Revision ID: 0015_browse_channels
Revises: 0014_channel_reads_channel_index
Create Date: 2026-06-03 13:00:00.000000

Backs the Browse Channels (channel-browser) feature:
- ``channel_notification_settings.hidden`` — per-(user, channel) opt-out: 1 =
  the user unchecked this channel in Browse Channels (hidden from sidebar).
- ``user_category_follows`` — per-(user, category) "Follow Category" state.

Both follow the sparse-override pattern (row only when non-default). Guarded so
they are safe no-ops on fresh DBs (migration 0001 runs
Base.metadata.create_all()).
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0015_browse_channels"
down_revision: Union[str, None] = "0014_channel_reads_channel_index"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _table_exists(conn: sa.engine.Connection, table: str) -> bool:
    inspector = sa.inspect(conn)
    return table in inspector.get_table_names()


def _column_exists(conn: sa.engine.Connection, table: str, column: str) -> bool:
    inspector = sa.inspect(conn)
    if table not in inspector.get_table_names():
        return False
    return any(col["name"] == column for col in inspector.get_columns(table))


def upgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()

    # 1. hidden flag on channel_notification_settings
    if _table_exists(conn, "channel_notification_settings") and not _column_exists(
        conn, "channel_notification_settings", "hidden"
    ):
        with op.batch_alter_table("channel_notification_settings") as batch_op:
            batch_op.add_column(
                sa.Column(
                    "hidden",
                    sa.Integer(),
                    nullable=False,
                    server_default=sa.text("0"),
                )
            )
            batch_op.create_check_constraint(
                "ck_ch_notif_hidden_bool", "hidden IN (0,1)"
            )

    # 2. user_category_follows table
    if not _table_exists(conn, "user_category_follows"):
        op.create_table(
            "user_category_follows",
            sa.Column("id", sa.Integer, primary_key=True, autoincrement=True),
            sa.Column(
                "user_id",
                sa.Integer,
                sa.ForeignKey("users.user_id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "category_id",
                sa.Integer,
                sa.ForeignKey(
                    "server_categories.category_id", ondelete="CASCADE"
                ),
                nullable=False,
            ),
            sa.Column(
                "followed", sa.Integer, nullable=False, server_default=sa.text("0")
            ),
            sa.UniqueConstraint(
                "user_id", "category_id", name="uq_cat_follow_user_category"
            ),
            sa.CheckConstraint("followed IN (0,1)", name="ck_cat_follow_bool"),
        )
        op.create_index(
            "idx_cat_follow_user", "user_category_follows", ["user_id"]
        )
        op.create_index(
            "idx_cat_follow_category", "user_category_follows", ["category_id"]
        )


def downgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()

    if _table_exists(conn, "user_category_follows"):
        op.drop_index("idx_cat_follow_category", table_name="user_category_follows")
        op.drop_index("idx_cat_follow_user", table_name="user_category_follows")
        op.drop_table("user_category_follows")

    if _column_exists(conn, "channel_notification_settings", "hidden"):
        with op.batch_alter_table("channel_notification_settings") as batch_op:
            batch_op.drop_constraint("ck_ch_notif_hidden_bool", type_="check")
            batch_op.drop_column("hidden")
