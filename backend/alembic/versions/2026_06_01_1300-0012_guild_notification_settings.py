"""Add guild_notification_settings table.

Revision ID: 0012_guild_notification_settings
Revises: 0014_user_settings_chat_font_size
Create Date: 2026-06-01 13:00:00.000000

Per-(user, guild) notification settings — guild-level mute + notif level +
hide-muted-channels. Sparse: rows created only when a user changes a guild's
default. Guarded create_table so it's a safe no-op on fresh DBs (migration 0001
runs Base.metadata.create_all()).
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0012_guild_notification_settings"
down_revision: Union[str, None] = "0014_user_settings_chat_font_size"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _table_exists(conn: sa.engine.Connection, table: str) -> bool:
    inspector = sa.inspect(conn)
    return table in inspector.get_table_names()


def upgrade() -> None:
    conn = op.get_bind()
    if _table_exists(conn, "guild_notification_settings"):
        return
    op.create_table(
        "guild_notification_settings",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=True),
        sa.Column(
            "user_id",
            sa.Integer,
            sa.ForeignKey("users.user_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "server_id",
            sa.Integer,
            sa.ForeignKey("servers.server_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "level", sa.String(16), nullable=False, server_default=sa.text("'all'")
        ),
        sa.Column("mute_until", sa.DateTime, nullable=True),
        sa.Column(
            "mute_forever", sa.Integer, nullable=False, server_default=sa.text("0")
        ),
        sa.Column(
            "hide_muted_channels",
            sa.Integer,
            nullable=False,
            server_default=sa.text("0"),
        ),
        sa.UniqueConstraint(
            "user_id", "server_id", name="uq_guild_notif_user_server"
        ),
        sa.CheckConstraint(
            "level IN ('all','mentions','nothing')", name="ck_guild_notif_level"
        ),
        sa.CheckConstraint(
            "mute_forever IN (0,1)", name="ck_guild_notif_mute_forever_bool"
        ),
        sa.CheckConstraint(
            "hide_muted_channels IN (0,1)", name="ck_guild_notif_hide_muted_bool"
        ),
    )
    op.create_index(
        "idx_guild_notif_user", "guild_notification_settings", ["user_id"]
    )


def downgrade() -> None:
    conn = op.get_bind()
    if not _table_exists(conn, "guild_notification_settings"):
        return
    op.drop_index("idx_guild_notif_user", table_name="guild_notification_settings")
    op.drop_table("guild_notification_settings")
