"""Add channel_notification_settings table.

Revision ID: 0005_channel_notification_settings
Revises: 0006_system_channel_flags
Create Date: 2026-05-28 12:00:00.000000

Per-(user, channel) notification settings — mute state + notif level. Sparse:
rows are only created when a user changes a channel's default.

Note: migration 0001 uses Base.metadata.create_all(), so on a fresh DB this
table is already present (it exists on the live model). This migration guards
the create_table so it remains a safe no-op on fresh DBs while still upgrading
older databases that predate the model change.
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0005_channel_notification_settings"
down_revision: Union[str, None] = "0006_system_channel_flags"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _table_exists(conn: sa.engine.Connection, table: str) -> bool:
    inspector = sa.inspect(conn)
    return table in inspector.get_table_names()


def upgrade() -> None:
    conn = op.get_bind()
    if _table_exists(conn, "channel_notification_settings"):
        return
    op.create_table(
        "channel_notification_settings",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=True),
        sa.Column(
            "user_id",
            sa.Integer,
            sa.ForeignKey("users.user_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "channel_id",
            sa.Integer,
            sa.ForeignKey("channels.channel_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "level",
            sa.String(16),
            nullable=False,
            server_default=sa.text("'category'"),
        ),
        sa.Column("mute_until", sa.DateTime, nullable=True),
        sa.Column(
            "mute_forever",
            sa.Integer,
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.UniqueConstraint(
            "user_id", "channel_id", name="uq_ch_notif_user_channel"
        ),
        sa.CheckConstraint(
            "level IN ('category','all','mentions','nothing')",
            name="ck_ch_notif_level",
        ),
        sa.CheckConstraint(
            "mute_forever IN (0,1)", name="ck_ch_notif_mute_forever_bool"
        ),
    )
    op.create_index(
        "idx_ch_notif_user", "channel_notification_settings", ["user_id"]
    )
    op.create_index(
        "idx_ch_notif_channel", "channel_notification_settings", ["channel_id"]
    )


def downgrade() -> None:
    conn = op.get_bind()
    if not _table_exists(conn, "channel_notification_settings"):
        return
    op.drop_index("idx_ch_notif_channel", table_name="channel_notification_settings")
    op.drop_index("idx_ch_notif_user", table_name="channel_notification_settings")
    op.drop_table("channel_notification_settings")
