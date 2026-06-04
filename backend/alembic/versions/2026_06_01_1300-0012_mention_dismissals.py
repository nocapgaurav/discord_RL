"""Add mention_dismissals table (Inbox › Mentions per-message dismissal).

Revision ID: 0012_mention_dismissals
Revises: 0011_forum_channel_display_settings
Create Date: 2026-06-01 13:00:00.000000

The Inbox's Mentions tab is computed live from ``message_mentions`` joined to
``messages``. Clicking the per-message "✕" permanently clears that one mention
from the user's inbox (Discord's "acknowledge mention"). ``channel_reads`` is a
per-channel watermark and cannot express a single-message dismissal, so the ack
lives in its own per-(user, message) table.

Purely additive — creates one new table; no existing column / data changes.
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0012_mention_dismissals"
down_revision: Union[str, None] = "0011_forum_channel_display_settings"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _table_exists(conn: sa.engine.Connection, table: str) -> bool:
    inspector = sa.inspect(conn)
    return inspector.has_table(table)


def upgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if _table_exists(conn, "mention_dismissals"):
        return
    op.create_table(
        "mention_dismissals",
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("message_id", sa.Integer(), nullable=False),
        sa.Column(
            "dismissed_at",
            sa.DateTime(),
            nullable=False,
            server_default=sa.text("CURRENT_TIMESTAMP"),
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.user_id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["message_id"], ["messages.message_id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "message_id"),
    )
    # The composite PK (user_id, message_id) already provides the lookup index —
    # no separate index needed.


def downgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if not _table_exists(conn, "mention_dismissals"):
        return
    op.drop_table("mention_dismissals")
