"""Forum-channel display defaults on ``channels``.

Adds the forum Overview-tab settings that Discord exposes on a forum/media
channel: the default post layout (list/gallery), default sort order (recent
activity / creation date), default tag-matching behaviour (match some / all),
and the per-thread "Messages" slowmode (distinct from the channel-level
new-post slowmode in ``rate_limit_per_user``).

The "require members to select tags when posting" toggle is NOT a new column —
it reuses the existing ``channels.flags`` bitfield (REQUIRE_TAG = 1<<4 = 16),
mirroring Discord's ``ChannelFlags`` enum.

Note: migration 0001 uses ``Base.metadata.create_all()`` so fresh DBs already
include these columns. This migration brings older DBs forward.

Revision ID: 0011_forum_channel_display_settings
Revises: 0009_forum_tags_and_default_reaction
Create Date: 2026-05-31 10:00:00.000000
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0011_forum_channel_display_settings"
down_revision = "0009_forum_tags_and_default_reaction"
branch_labels = None
depends_on = None


def _has_column(conn: sa.engine.Connection, table: str, column: str) -> bool:
    row = conn.execute(
        sa.text(f"SELECT 1 FROM pragma_table_info('{table}') WHERE name = :n"),
        {"n": column},
    ).fetchone()
    return row is not None


def upgrade() -> None:
    conn = op.get_bind()

    if not _has_column(conn, "channels", "default_forum_layout"):
        op.add_column(
            "channels",
            sa.Column(
                "default_forum_layout",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),
        )
    if not _has_column(conn, "channels", "default_sort_order"):
        op.add_column(
            "channels",
            sa.Column("default_sort_order", sa.Integer(), nullable=True),
        )
    if not _has_column(conn, "channels", "default_tag_setting"):
        op.add_column(
            "channels",
            sa.Column(
                "default_tag_setting",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),
        )
    if not _has_column(conn, "channels", "default_thread_rate_limit_per_user"):
        op.add_column(
            "channels",
            sa.Column(
                "default_thread_rate_limit_per_user",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),
        )


def downgrade() -> None:
    conn = op.get_bind()
    with op.batch_alter_table("channels") as batch_op:
        if _has_column(conn, "channels", "default_thread_rate_limit_per_user"):
            batch_op.drop_column("default_thread_rate_limit_per_user")
        if _has_column(conn, "channels", "default_tag_setting"):
            batch_op.drop_column("default_tag_setting")
        if _has_column(conn, "channels", "default_sort_order"):
            batch_op.drop_column("default_sort_order")
        if _has_column(conn, "channels", "default_forum_layout"):
            batch_op.drop_column("default_forum_layout")
