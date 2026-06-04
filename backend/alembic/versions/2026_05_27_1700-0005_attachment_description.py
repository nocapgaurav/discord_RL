"""Add a `description` (alt text) column to message_attachments.

Revision ID: 0005_attachment_description
Revises: 0004_messaging_indexes
Create Date: 2026-05-27 17:00:00.000000

Discord lets a sender attach alt text ("description") to each staged file from
the composer's per-attachment edit dialog. `is_spoiler` already exists on the
model; this adds the missing alt-text column. Idempotent — create_all on a fresh
DB already builds the column from the model, so guard against re-adding it.
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0005_attachment_description"
down_revision: Union[str, None] = "0004_messaging_indexes"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_column(bind: sa.engine.Connection, table: str, column: str) -> bool:
    return column in {c["name"] for c in sa.inspect(bind).get_columns(table)}


def upgrade() -> None:
    bind = op.get_bind()
    if not _has_column(bind, "message_attachments", "description"):
        op.add_column("message_attachments", sa.Column("description", sa.Text(), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    if _has_column(bind, "message_attachments", "description"):
        op.drop_column("message_attachments", "description")
