"""Add display label + Elevated/Moderator badge flags to the permission catalog.

Revision ID: 0016_permission_labels_badges
Revises: 0015_msg_user_channel_index
Create Date: 2026-06-03 11:00:00.000000

The Mod View → Mod Permissions page renders each permission with Discord's
official display label (e.g. "Kick, Approve, and Reject Members", not the
title-cased key), plus an "Elevated" shield badge on dangerous perms and a
"Moderator" tag on mod-tier perms. These join the existing `category` +
`description` as per-permission catalog metadata.

`label` defaults null (client falls back to the title-cased key); `elevated` /
`moderator` are 0/1 flags defaulting 0. Values seeded below for all 50 entries.

Purely additive — no existing column/data change. Idempotent (column-exists
guard + per-key UPDATEs).
"""

from __future__ import annotations

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0016_permission_labels_badges"
down_revision: Union[str, None] = "0015_msg_user_channel_index"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

# Discord's official display labels, keyed by the catalog `key` (bit order).
_LABELS = {
    "view_channels": "View Channels",
    "manage_channels": "Manage Channels",
    "manage_roles": "Manage Roles",
    "create_expressions": "Create Expressions",
    "manage_expressions": "Manage Expressions",
    "view_audit_log": "View Audit Log",
    "manage_webhooks": "Manage Webhooks",
    "manage_server": "Manage Server",
    "create_invite": "Create Invite",
    "change_nickname": "Change Nickname",
    "manage_nicknames": "Manage Nicknames",
    "kick_members": "Kick, Approve, and Reject Members",
    "ban_members": "Ban Members",
    "timeout_members": "Timeout Members",
    "send_messages": "Send Messages and Create Posts",
    "send_messages_in_threads": "Send Messages in Threads and Posts",
    "create_public_threads": "Create Public Threads",
    "create_private_threads": "Create Private Threads",
    "embed_links": "Embed Links",
    "attach_files": "Attach Files",
    "add_reactions": "Add Reactions",
    "use_external_emoji": "Use External Emoji",
    "use_external_stickers": "Use External Stickers",
    "mention_everyone": "Mention @everyone, @here, and All Roles",
    "manage_messages": "Manage Messages",
    "pin_messages": "Pin Messages",
    "bypass_slowmode": "Bypass Slowmode",
    "manage_threads": "Manage Threads and Posts",
    "read_message_history": "Read Message History",
    "send_tts_messages": "Send Text-to-Speech Messages",
    "send_voice_messages": "Send Voice Messages",
    "create_polls": "Create Polls",
    "connect": "Connect",
    "speak": "Speak",
    "video": "Video",
    "use_soundboard": "Use Soundboard",
    "use_external_sounds": "Use External Sounds",
    "use_voice_activity": "Use Voice Activity",
    "priority_speaker": "Priority Speaker",
    "mute_members": "Mute Members",
    "deafen_members": "Deafen Members",
    "move_members": "Move Members",
    "set_voice_channel_status": "Set Voice Channel Status",
    "use_application_commands": "Use Application Commands",
    "use_activities": "Use Activities",
    "use_external_apps": "Use External Apps",
    "create_events": "Create Events",
    "manage_events": "Manage Events",
    "administrator": "Administrator",
    "request_to_speak": "Request to Speak",
}

# Dangerous perms shown with the "Elevated" shield badge.
_ELEVATED = (
    "manage_channels",
    "manage_roles",
    "manage_server",
    "kick_members",
    "ban_members",
    "timeout_members",
    "manage_messages",
    "manage_threads",
    "administrator",
)

# Mod-tier perms shown with the "Moderator" tag.
_MODERATOR = (
    "create_expressions",
    "manage_expressions",
    "manage_webhooks",
    "mention_everyone",
    "create_events",
    "manage_events",
)


def _column_exists(conn: sa.engine.Connection, table: str, column: str) -> bool:
    inspector = sa.inspect(conn)
    return any(c["name"] == column for c in inspector.get_columns(table))


def upgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    if not _column_exists(conn, "permissions", "label"):
        op.add_column("permissions", sa.Column("label", sa.String(64), nullable=True))
    if not _column_exists(conn, "permissions", "elevated"):
        op.add_column(
            "permissions",
            sa.Column("elevated", sa.Integer(), nullable=False, server_default="0"),
        )
    if not _column_exists(conn, "permissions", "moderator"):
        op.add_column(
            "permissions",
            sa.Column("moderator", sa.Integer(), nullable=False, server_default="0"),
        )

    # One executemany per column instead of 66 individual round-trips.
    conn.execute(
        sa.text("UPDATE permissions SET label = :label WHERE key = :key"),
        [{"label": label, "key": key} for key, label in _LABELS.items()],
    )
    conn.execute(
        sa.text("UPDATE permissions SET elevated = 1 WHERE key = :key"),
        [{"key": key} for key in _ELEVATED],
    )
    conn.execute(
        sa.text("UPDATE permissions SET moderator = 1 WHERE key = :key"),
        [{"key": key} for key in _MODERATOR],
    )


def downgrade() -> None:
    conn: sa.engine.Connection = op.get_bind()
    for column in ("moderator", "elevated", "label"):
        if _column_exists(conn, "permissions", column):
            op.drop_column("permissions", column)
