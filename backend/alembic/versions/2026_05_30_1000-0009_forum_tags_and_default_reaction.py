"""Forum tag tables + channels.default_reaction_emoji columns.

Discord forum channels carry up to 20 channel-scoped tags (``forum_tags``) and
each forum post (a thread under a forum channel) can have multiple tags applied
(``forum_post_tags``). Forum channels also expose a "default reaction" emoji
that appears on every post card; modelled as nullable columns on ``channels``
following the same shape as ``reactions`` (zero-or-exactly-one of the two
columns is non-null).

Note: migration 0001 uses ``Base.metadata.create_all()`` so fresh DBs already
include the forum tag tables and (after this revision lands) the new
``channels`` columns. This migration brings older DBs forward.

Revision ID: 0009_forum_tags_and_default_reaction
Revises: 0013_guild_invites_paused
Create Date: 2026-05-30 10:00:00.000000
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0009_forum_tags_and_default_reaction"
down_revision = "0013_guild_invites_paused"
branch_labels = None
depends_on = None


def _has_column(conn: sa.engine.Connection, table: str, column: str) -> bool:
    row = conn.execute(
        sa.text(f"SELECT 1 FROM pragma_table_info('{table}') WHERE name = :n"),
        {"n": column},
    ).fetchone()
    return row is not None


def _has_table(conn: sa.engine.Connection, table: str) -> bool:
    row = conn.execute(
        sa.text(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name=:n"
        ),
        {"n": table},
    ).fetchone()
    return row is not None


def upgrade() -> None:
    conn = op.get_bind()

    if not _has_table(conn, "forum_tags"):
        op.create_table(
            "forum_tags",
            sa.Column("tag_id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column(
                "channel_id",
                sa.Integer(),
                sa.ForeignKey("channels.channel_id", ondelete="CASCADE"),
                nullable=False,
                index=True,
            ),
            sa.Column("name", sa.String(20), nullable=False),
            sa.Column("emoji", sa.String(16), nullable=True),
            sa.Column(
                "custom_emoji_id",
                sa.Integer(),
                sa.ForeignKey("custom_emojis.emoji_id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column(
                "moderated", sa.Integer(), nullable=False, server_default=sa.text("0")
            ),
            sa.Column(
                "position", sa.Integer(), nullable=False, server_default=sa.text("0")
            ),
            sa.UniqueConstraint("channel_id", "name", name="uniq_forum_tag_name"),
        )

    if not _has_table(conn, "forum_post_tags"):
        op.create_table(
            "forum_post_tags",
            sa.Column(
                "channel_id",
                sa.Integer(),
                sa.ForeignKey("channels.channel_id", ondelete="CASCADE"),
                primary_key=True,
            ),
            sa.Column(
                "tag_id",
                sa.Integer(),
                sa.ForeignKey("forum_tags.tag_id", ondelete="CASCADE"),
                primary_key=True,
            ),
        )

    # SQLite cannot ALTER a table to add a column carrying a constraint (the FK
    # below) via plain `op.add_column` — it raises "No support for ALTER of
    # constraints". Use batch mode (copy-and-move) for the channels column adds,
    # mirroring this migration's own downgrade. Guarded so it stays idempotent.
    need_default_emoji = not _has_column(conn, "channels", "default_reaction_emoji")
    need_default_emoji_id = not _has_column(conn, "channels", "default_reaction_emoji_id")
    if need_default_emoji or need_default_emoji_id:
        with op.batch_alter_table("channels") as batch_op:
            if need_default_emoji:
                batch_op.add_column(
                    sa.Column("default_reaction_emoji", sa.String(64), nullable=True),
                )
            if need_default_emoji_id:
                batch_op.add_column(
                    sa.Column(
                        "default_reaction_emoji_id",
                        sa.Integer(),
                        sa.ForeignKey(
                            "custom_emojis.emoji_id",
                            ondelete="SET NULL",
                            name="fk_channels_default_reaction_emoji_id",
                        ),
                        nullable=True,
                    ),
                )


def downgrade() -> None:
    conn = op.get_bind()
    with op.batch_alter_table("channels") as batch_op:
        if _has_column(conn, "channels", "default_reaction_emoji_id"):
            batch_op.drop_column("default_reaction_emoji_id")
        if _has_column(conn, "channels", "default_reaction_emoji"):
            batch_op.drop_column("default_reaction_emoji")
    if _has_table(conn, "forum_post_tags"):
        op.drop_table("forum_post_tags")
    if _has_table(conn, "forum_tags"):
        op.drop_table("forum_tags")
