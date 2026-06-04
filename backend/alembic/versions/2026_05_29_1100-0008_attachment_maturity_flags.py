"""Add is_mature and is_graphic flags to message_attachments.

Revision ID: 0008_attachment_maturity_flags
Revises: 0007_channel_is_likely_spam
Create Date: 2026-05-29 11:00:00.000000

Backs the Content & Social → "Sensitive content filters" panel. The frontend
attachment renderer reads these flags alongside the user's per-category /
per-context preference (Show / Blur / Block) and either renders the image
normally, blurs it behind a click-to-reveal scrim, or replaces it with a
"Blocked" placeholder.

Note: migration 0001 uses `Base.metadata.create_all()` so fresh DBs already
include the new columns from the model. On older DBs this migration adds them.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0008_attachment_maturity_flags"
down_revision = "0007_channel_is_likely_spam"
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
    if not _has_column(conn, "message_attachments", "is_mature"):
        op.add_column(
            "message_attachments",
            sa.Column(
                "is_mature",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),
        )
    if not _has_column(conn, "message_attachments", "is_graphic"):
        op.add_column(
            "message_attachments",
            sa.Column(
                "is_graphic",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            ),
        )


def downgrade() -> None:
    conn = op.get_bind()
    with op.batch_alter_table("message_attachments") as batch_op:
        if _has_column(conn, "message_attachments", "is_graphic"):
            batch_op.drop_column("is_graphic")
        if _has_column(conn, "message_attachments", "is_mature"):
            batch_op.drop_column("is_mature")
