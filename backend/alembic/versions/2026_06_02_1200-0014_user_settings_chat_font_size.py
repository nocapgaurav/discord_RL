"""Add `chat_font_size` to `user_settings` (Accessibility › Text size in chat).

Revision ID: 0014_user_settings_chat_font_size
Revises: 0013_msg_mentions_everyone_index
Create Date: 2026-06-02 12:00:00.000000

Persists the Accessibility "Text size in chat" slider (12–24 px, default 16).
Additive column on the canonical per-user `user_settings` row. Idempotent.
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0014_user_settings_chat_font_size"
down_revision: Union[str, None] = "0013_msg_mentions_everyone_index"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(conn: sa.engine.Connection, table: str, column: str) -> bool:
    inspector = sa.inspect(conn)
    return any(col["name"] == column for col in inspector.get_columns(table))


def upgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if not _column_exists(conn, "user_settings", "chat_font_size"):
        with op.batch_alter_table("user_settings") as batch_op:
            batch_op.add_column(
                sa.Column(
                    "chat_font_size",
                    sa.Integer(),
                    nullable=False,
                    server_default=sa.text("16"),
                )
            )
            batch_op.create_check_constraint(
                "user_settings_chat_font_size_check",
                "chat_font_size BETWEEN 12 AND 24",
            )


def downgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if _column_exists(conn, "user_settings", "chat_font_size"):
        with op.batch_alter_table("user_settings") as batch_op:
            batch_op.drop_constraint(
                "user_settings_chat_font_size_check", type_="check"
            )
            batch_op.drop_column("chat_font_size")
