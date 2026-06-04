"""Index friends.updated_at for the relationships-list sort.

Revision ID: 0005_index_friends_updated_at
Revises: 0004_server_member_pronouns
Create Date: 2026-05-28 10:00:00.000000

`list_relationships` now orders by `Friend.updated_at.desc()` so newly-accepted
friends bubble to the top of the All tab + DM sidebar. Without an index this
forces a filesort on every call once the friends table grows. The model now
declares `index=True`; this migration creates the index on databases that
were initialised before that change.

Note: migration 0001 uses `Base.metadata.create_all()`, which already picks
up `index=True` on a fresh DB — so this migration is a no-op there
(`checkfirst=True` style via `if_not_exists`). On an older DB it adds the
index.
"""

from __future__ import annotations

from alembic import op

revision = "0005_index_friends_updated_at"
down_revision = "0004_server_member_pronouns"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index(
        "ix_friends_updated_at",
        "friends",
        ["updated_at"],
        if_not_exists=True,
    )


def downgrade() -> None:
    op.drop_index("ix_friends_updated_at", table_name="friends", if_exists=True)
