"""Add member-list role grouping indexes.

Revision ID: 0012_role_member_list_indexes
Revises: 0011_category_permission_overwrites
Create Date: 2026-06-01 12:00:00.000000

Purely additive read-path indexes for the server member-list panel, which now
groups members by their highest hoisted role. The `list_members` endpoint runs
two guild-scoped role queries (highest colored role, highest hoisted role) that
ORDER BY `roles.position` and filter `roles.hoist`:

- `idx_roles_server_position` on `roles (server_id, position)` — serves the
  per-guild `ORDER BY position DESC` in both role queries.
- `idx_roles_server_hoist` on `roles (server_id, hoist)` — serves the
  `WHERE hoist = 1` filter on the hoist-role query.

No column / data changes — safe for any feature already reading `roles`.
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0012_role_member_list_indexes"
down_revision: Union[str, None] = "0011_category_permission_overwrites"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _index_exists(conn: sa.engine.Connection, table: str, index: str) -> bool:
    inspector = sa.inspect(conn)
    return any(ix["name"] == index for ix in inspector.get_indexes(table))


def upgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if not _index_exists(conn, "roles", "idx_roles_server_position"):
        op.create_index(
            "idx_roles_server_position",
            "roles",
            ["server_id", "position"],
        )
    if not _index_exists(conn, "roles", "idx_roles_server_hoist"):
        op.create_index(
            "idx_roles_server_hoist",
            "roles",
            ["server_id", "hoist"],
        )


def downgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if _index_exists(conn, "roles", "idx_roles_server_hoist"):
        op.drop_index("idx_roles_server_hoist", table_name="roles")
    if _index_exists(conn, "roles", "idx_roles_server_position"):
        op.drop_index("idx_roles_server_position", table_name="roles")
