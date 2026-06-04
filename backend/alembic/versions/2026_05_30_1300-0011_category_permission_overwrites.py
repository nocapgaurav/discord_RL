"""Add category_permission_overwrites (per-category role/member allow-deny).

Revision ID: 0011_category_permission_overwrites
Revises: 0010_quick_switcher_indexes
Create Date: 2026-05-30 13:00:00.000000

Mirrors ``channel_permission_overwrites`` but keyed by ``category_id``. Powers
category-level permissions + copy-based channel↔category permission sync: a
channel created under a category (or "Sync Now") copies the category's
overwrites onto itself.
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0011_category_permission_overwrites"
down_revision: Union[str, None] = "0010_quick_switcher_indexes"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _has_table(bind: sa.engine.Connection, table: str) -> bool:
    return sa.inspect(bind).has_table(table)


def upgrade() -> None:
    # The initial schema is built via create_all (model-driven), so on a fresh
    # database this table — and its model-declared index on `category_id`
    # (auto-named `ix_category_permission_overwrites_category_id`) — already
    # exist. Only build it for older databases that predate the model.
    bind = op.get_bind()
    if _has_table(bind, "category_permission_overwrites"):
        return
    op.create_table(
        "category_permission_overwrites",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "category_id",
            sa.Integer(),
            sa.ForeignKey("server_categories.category_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "role_id",
            sa.Integer(),
            sa.ForeignKey("roles.role_id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "user_id",
            sa.Integer(),
            sa.ForeignKey("users.user_id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column("allow_bits", sa.String(length=32), nullable=False, server_default="0"),
        sa.Column("deny_bits", sa.String(length=32), nullable=False, server_default="0"),
        sa.UniqueConstraint("category_id", "role_id", name="uniq_cat_overwrite_role"),
        sa.UniqueConstraint("category_id", "user_id", name="uniq_cat_overwrite_user"),
        sa.CheckConstraint(
            "(role_id IS NULL) <> (user_id IS NULL)",
            name="cat_overwrite_exactly_one_target",
        ),
    )
    # Match the model's auto-generated index name (column `index=True`) so the
    # old-DB upgrade path produces a schema identical to create_all.
    op.create_index(
        "ix_category_permission_overwrites_category_id",
        "category_permission_overwrites",
        ["category_id"],
    )


def downgrade() -> None:
    bind = op.get_bind()
    if not _has_table(bind, "category_permission_overwrites"):
        return
    op.drop_index(
        "ix_category_permission_overwrites_category_id",
        table_name="category_permission_overwrites",
    )
    op.drop_table("category_permission_overwrites")
