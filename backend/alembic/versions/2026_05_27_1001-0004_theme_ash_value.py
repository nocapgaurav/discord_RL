"""Add 'ash' to user_settings theme check constraint.

Revision ID: 0004_theme_ash_value
Revises: 0003_appearance_toggles
Create Date: 2026-05-27 10:01:00.000000

Note: migration 0001 uses Base.metadata.create_all() which already picks up
the updated constraint from the model.  On a fresh DB this migration is a no-op.
On an older DB (where the table was created with the old constraint text), this
patches the stored CREATE TABLE statement via sqlite_master so that 'ash' becomes
a valid theme value.
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "0004_theme_ash_value"
down_revision = "0003_appearance_toggles"
branch_labels = None
depends_on = None

_OLD_CHECK = "theme IN ('dark','light','onyx','system')"
_NEW_CHECK = "theme IN ('dark','light','ash','onyx','system')"


def _check_needs_update(conn: sa.engine.Connection, target: str) -> bool:
    """Return True if sqlite_master contains *target* in the user_settings DDL."""
    row = conn.execute(
        sa.text(
            "SELECT sql FROM sqlite_master "
            "WHERE type='table' AND name='user_settings'"
        )
    ).fetchone()
    if row is None:
        return False
    return target in (row[0] or "")


def _apply_schema_patch(
    conn: sa.engine.Connection, old: str, new: str
) -> None:
    """Patch sqlite_master with writable_schema, always turn it back OFF."""
    conn.execute(sa.text("PRAGMA writable_schema = ON"))
    try:
        conn.execute(
            sa.text(
                "UPDATE sqlite_master SET sql = REPLACE(sql, :old, :new) "
                "WHERE type='table' AND name='user_settings'"
            ),
            {"old": old, "new": new},
        )
    finally:
        conn.execute(sa.text("PRAGMA writable_schema = OFF"))

    result = conn.execute(sa.text("PRAGMA integrity_check")).fetchone()
    if result is None or result[0] != "ok":
        raise RuntimeError(
            f"SQLite integrity_check failed after schema patch: {result}"
        )


def upgrade() -> None:
    conn = op.get_bind()
    if not _check_needs_update(conn, _OLD_CHECK):
        # Either the table already has the new constraint, or doesn't exist yet.
        return
    _apply_schema_patch(conn, _OLD_CHECK, _NEW_CHECK)


def downgrade() -> None:
    conn = op.get_bind()
    if not _check_needs_update(conn, _NEW_CHECK):
        return
    _apply_schema_patch(conn, _NEW_CHECK, _OLD_CHECK)
