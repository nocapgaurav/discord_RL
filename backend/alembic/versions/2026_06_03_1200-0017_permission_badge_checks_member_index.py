"""Constrain permission badge flags to 0/1 and index server_members for prune.

Revision ID: 0017_permission_badge_checks_member_index
Revises: 0016_permission_labels_badges
Create Date: 2026-06-03 12:00:00.000000

Two hardening changes flagged in review:

1. `permissions.elevated` / `permissions.moderator` (added in 0016) are
   boolean-like 0/1 flags but the column type permits any integer, so bad
   seed/migration data could persist invalid badge states. Add table-level
   CHECK constraints `elevated IN (0, 1)` + `moderator IN (0, 1)`. On SQLite a
   CHECK can't be added in place, so the table is recreated via batch mode —
   reflection preserves the existing `permissions_category_check` + the unique
   constraints on `key` / `bit_position`.

2. `server_members.last_seen_at` (added in 0014) now backs the Members → Prune
   inactivity lookups (`WHERE server_id = ? ORDER BY last_seen_at`). Add a
   composite `(server_id, last_seen_at)` index so those queries seek instead of
   scanning as member counts grow.

Purely additive — no existing column/data change. Idempotent (constraint- and
index-existence guards).
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0017_permission_badge_checks_member_index"
down_revision: Union[str, None] = "0016_permission_labels_badges"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _check_exists(conn: sa.engine.Connection, table: str, name: str) -> bool:
    inspector = sa.inspect(conn)
    return any(c["name"] == name for c in inspector.get_check_constraints(table))


def _index_exists(conn: sa.engine.Connection, table: str, index: str) -> bool:
    inspector = sa.inspect(conn)
    return any(ix["name"] == index for ix in inspector.get_indexes(table))


def upgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()

    if not (
        _check_exists(conn, "permissions", "permissions_elevated_bool")
        and _check_exists(conn, "permissions", "permissions_moderator_bool")
    ):
        # recreate="always": reflect the existing table (keeping the category
        # CHECK + the key/bit_position UNIQUEs) and append the two flag checks.
        with op.batch_alter_table("permissions", recreate="always") as batch:
            batch.create_check_constraint("permissions_elevated_bool", "elevated IN (0, 1)")
            batch.create_check_constraint("permissions_moderator_bool", "moderator IN (0, 1)")

    if not _index_exists(conn, "server_members", "idx_server_members_server_last_seen"):
        op.create_index(
            "idx_server_members_server_last_seen",
            "server_members",
            ["server_id", "last_seen_at"],
        )


def downgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()

    if _index_exists(conn, "server_members", "idx_server_members_server_last_seen"):
        op.drop_index("idx_server_members_server_last_seen", table_name="server_members")

    elevated_exists = _check_exists(conn, "permissions", "permissions_elevated_bool")
    moderator_exists = _check_exists(conn, "permissions", "permissions_moderator_bool")
    if elevated_exists or moderator_exists:
        with op.batch_alter_table("permissions", recreate="always") as batch:
            if elevated_exists:
                batch.drop_constraint("permissions_elevated_bool", type_="check")
            if moderator_exists:
                batch.drop_constraint("permissions_moderator_bool", type_="check")
