"""Add thread_metadata.starter_message_id to link a thread to its origin message.

Revision ID: 0003_thread_starter_message
Revises: 0002_seed_lookups
Create Date: 2026-05-27 15:00:00.000000
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0003_thread_starter_message"
down_revision: Union[str, None] = "0002_seed_lookups"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_column(bind: sa.engine.Connection, table: str, column: str) -> bool:
    return column in {c["name"] for c in sa.inspect(bind).get_columns(table)}


def upgrade() -> None:
    # The initial schema is built via create_all (model-driven), so on a fresh
    # database this column already exists. Only add it for older 0002 databases.
    bind = op.get_bind()
    if not _has_column(bind, "thread_metadata", "starter_message_id"):
        with op.batch_alter_table("thread_metadata") as batch:
            batch.add_column(sa.Column("starter_message_id", sa.Integer(), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    if _has_column(bind, "thread_metadata", "starter_message_id"):
        with op.batch_alter_table("thread_metadata") as batch:
            batch.drop_column("starter_message_id")
