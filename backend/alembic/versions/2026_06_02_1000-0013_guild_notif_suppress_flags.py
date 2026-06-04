"""Add suppress / push flag columns to guild_notification_settings.

Revision ID: 0013_guild_notif_suppress_flags
Revises: 0012_guild_notification_settings
Create Date: 2026-06-02 10:00:00.000000

Adds the five Discord guild-notification toggles surfaced in the server-rail
right-click "Notification Settings" flyout: suppress_everyone, suppress_roles,
suppress_highlights, mute_new_events, mobile_push (push defaults ON). Guarded so
it's a no-op on fresh DBs where create_all() already built the full model.
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0013_guild_notif_suppress_flags"
down_revision: Union[str, None] = "0012_guild_notification_settings"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

_COLUMNS = (
    ("suppress_everyone", "0"),
    ("suppress_roles", "0"),
    ("suppress_highlights", "0"),
    ("mute_new_events", "0"),
    ("mobile_push", "1"),
)


def _existing_columns(conn: sa.engine.Connection) -> set[str]:
    inspector = sa.inspect(conn)
    if "guild_notification_settings" not in inspector.get_table_names():
        return set()
    return {c["name"] for c in inspector.get_columns("guild_notification_settings")}


def upgrade() -> None:
    conn = op.get_bind()
    existing = _existing_columns(conn)
    if not existing:
        # Table absent on a fresh DB (create_all built it with these columns).
        return
    for name, default in _COLUMNS:
        if name not in existing:
            op.add_column(
                "guild_notification_settings",
                sa.Column(
                    name,
                    sa.Integer,
                    nullable=False,
                    server_default=sa.text(default),
                ),
            )


def downgrade() -> None:
    conn = op.get_bind()
    existing = _existing_columns(conn)
    for name, _ in _COLUMNS:
        if name in existing:
            op.drop_column("guild_notification_settings", name)
