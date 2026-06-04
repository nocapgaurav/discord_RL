"""Add servers.invites_paused (server-wide Pause Invites toggle).

Revision ID: 0013_guild_invites_paused
Revises: 0012_role_member_list_indexes
Create Date: 2026-06-01 12:00:00.000000

Adds the ``invites_paused`` flag to ``servers`` that powers the server-settings
Invites panel's "Pause Invites" button. When set, invite creation is rejected
and resolution is blocked until an admin resumes. Mirrors Discord's
INVITES_DISABLED guild feature.
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0013_guild_invites_paused"
down_revision: Union[str, None] = "0012_role_member_list_indexes"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_column(bind: sa.engine.Connection, table: str, column: str) -> bool:
    return any(c["name"] == column for c in sa.inspect(bind).get_columns(table))


def upgrade() -> None:
    # The initial schema is built via create_all (model-driven), so on a fresh
    # database the column already exists. Only add it for older databases that
    # predate the model.
    bind = op.get_bind()
    if _has_column(bind, "servers", "invites_paused"):
        return
    op.add_column(
        "servers",
        sa.Column(
            "invites_paused",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )


def downgrade() -> None:
    bind = op.get_bind()
    if not _has_column(bind, "servers", "invites_paused"):
        return
    op.drop_column("servers", "invites_paused")
