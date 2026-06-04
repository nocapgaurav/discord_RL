"""Initial Discord-clone schema.

Creates every table in ``app.models`` plus the ``moderator_actions`` SQL view.

This migration intentionally uses ``Base.metadata.create_all(bind=...)`` rather
than handwritten ``op.create_table`` blocks because:

* the schema is large (~50 tables, ~750 columns) — the create-all path is the
  single source of truth (the models themselves) and prevents drift between
  ``models/`` and an Alembic snapshot;
* every model already carries its full CHECK constraint, UniqueConstraint, and
  Index list via ``__table_args__``;
* the cyclic ``servers`` ↔ ``channels`` reference (afk/system/rules/public_updates
  channel pointers) is modelled as plain ``Integer`` columns *without* a
  ``ForeignKey`` declaration to keep table creation order linear.

Downgrade calls ``drop_all`` for the same reason.

Revision ID: 0001_initial_schema
Revises: add_db_changelog_001
Create Date: 2026-05-26 10:00:00.000000
"""

from __future__ import annotations

from typing import Sequence, Union

from alembic import op

from app.db.base import Base

# Importing the models package registers every Table with ``Base.metadata``.
import app.models  # noqa: F401


revision: str = "0001_initial_schema"
down_revision: Union[str, None] = "add_db_changelog_001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# Tables that already exist from prior migrations — must be skipped when we call
# ``Base.metadata.create_all`` so we don't re-create them.
_PRE_EXISTING_TABLES = {"dbchangelog", "dummy_rl_env_mock_table"}


# ``moderator_actions`` is a read-only view over ``audit_logs`` (subset filter).
_MODERATOR_ACTIONS_VIEW = """
CREATE VIEW IF NOT EXISTS moderator_actions AS
    SELECT *
    FROM audit_logs
    WHERE action_type IN (
        'kick','ban','unban',
        'timeout_apply','timeout_remove',
        'disconnect','prune','bulk_delete'
    )
"""


def upgrade() -> None:
    bind = op.get_bind()
    new_tables = [
        table
        for table in Base.metadata.sorted_tables
        if table.name not in _PRE_EXISTING_TABLES
    ]
    Base.metadata.create_all(bind=bind, tables=new_tables, checkfirst=True)
    op.execute(_MODERATOR_ACTIONS_VIEW)


def downgrade() -> None:
    op.execute("DROP VIEW IF EXISTS moderator_actions")
    bind = op.get_bind()
    drop_tables = [
        table
        for table in reversed(Base.metadata.sorted_tables)
        if table.name not in _PRE_EXISTING_TABLES
    ]
    Base.metadata.drop_all(bind=bind, tables=drop_tables, checkfirst=True)
