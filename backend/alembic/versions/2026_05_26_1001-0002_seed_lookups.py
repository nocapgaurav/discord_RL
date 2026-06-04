"""Seed catalog lookups: permissions, nitro tiers, server boost levels, current user.

Revision ID: 0002_seed_lookups
Revises: 0001_initial_schema
Create Date: 2026-05-26 10:01:00.000000
"""

from __future__ import annotations

from typing import Sequence, Union

from alembic import op
from sqlalchemy import column, table
from sqlalchemy.sql.sqltypes import Float, Integer, String, Text


revision: str = "0002_seed_lookups"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


# ── Permissions (50 entries, bit_position 0..49) ─────────────────────────────
_PERMISSIONS = [
    # general
    ("view_channels", "general"),
    ("manage_channels", "general"),
    ("manage_roles", "general"),
    ("create_expressions", "general"),
    ("manage_expressions", "general"),
    ("view_audit_log", "general"),
    ("manage_webhooks", "general"),
    ("manage_server", "general"),
    # membership
    ("create_invite", "membership"),
    ("change_nickname", "membership"),
    ("manage_nicknames", "membership"),
    ("kick_members", "membership"),
    ("ban_members", "membership"),
    ("timeout_members", "membership"),
    # text
    ("send_messages", "text"),
    ("send_messages_in_threads", "text"),
    ("create_public_threads", "text"),
    ("create_private_threads", "text"),
    ("embed_links", "text"),
    ("attach_files", "text"),
    ("add_reactions", "text"),
    ("use_external_emoji", "text"),
    ("use_external_stickers", "text"),
    ("mention_everyone", "text"),
    ("manage_messages", "text"),
    ("pin_messages", "text"),
    ("bypass_slowmode", "text"),
    ("manage_threads", "text"),
    ("read_message_history", "text"),
    ("send_tts_messages", "text"),
    ("send_voice_messages", "text"),
    ("create_polls", "text"),
    # voice
    ("connect", "voice"),
    ("speak", "voice"),
    ("video", "voice"),
    ("use_soundboard", "voice"),
    ("use_external_sounds", "voice"),
    ("use_voice_activity", "voice"),
    ("priority_speaker", "voice"),
    ("mute_members", "voice"),
    ("deafen_members", "voice"),
    ("move_members", "voice"),
    ("set_voice_channel_status", "voice"),
    # apps
    ("use_application_commands", "apps"),
    ("use_activities", "apps"),
    ("use_external_apps", "apps"),
    # events
    ("create_events", "events"),
    ("manage_events", "events"),
    # advanced
    ("administrator", "advanced"),
    # spare slot reserved for future expansion (keep 50 entries)
    ("request_to_speak", "stage"),
]


# Discord-style per-permission descriptions (rendered under each toggle in the
# role / channel-overwrite permission lists). Keys with no entry fall back to
# the title-cased key.
_PERMISSION_DESCRIPTIONS = {
    "view_channels": "Allows members to view channels by default (excluding private channels).",
    "manage_channels": "Allows members to create, edit, or delete channels.",
    "manage_roles": "Allows members to create new roles and edit or delete roles lower than their highest role. Also allows members to change permissions of individual channels that they have access to.",
    "create_expressions": "Allows members to add custom emoji, stickers, and sounds in this server.",
    "manage_expressions": "Allows members to edit or remove custom emoji, stickers, and sounds in this server.",
    "view_audit_log": "Allows members to view a record of who made which changes in this server.",
    "manage_webhooks": "Allows members to create, edit, and delete webhooks.",
    "manage_server": "Allows members to change this server's name, switch regions, and add bots to this server.",
    "create_invite": "Allows members to invite new people to this server.",
    "change_nickname": "Allows members to change their own nickname, a custom name for just this server.",
    "manage_nicknames": "Allows members to change the nicknames of other members.",
    "kick_members": "Allows members to remove other members from this server. Kicked members can rejoin if they have another invite.",
    "ban_members": "Allows members to permanently ban other members from this server.",
    "timeout_members": "Members in timeout cannot send messages, reply in threads, react to messages, or speak in voice and Stage channels.",
    "send_messages": "Allows members to send messages in text channels.",
    "send_messages_in_threads": "Allows members to send messages in threads.",
    "create_public_threads": "Allows members to create threads that everyone in a channel can view.",
    "create_private_threads": "Allows members to create invite-only threads.",
    "embed_links": "Allows links that members share to show embedded content in text channels.",
    "attach_files": "Allows members to upload files or media in text channels.",
    "add_reactions": "Allows members to add new emoji reactions to a message.",
    "use_external_emoji": "Allows members to use emoji from other servers, if they're a Discord Nitro member.",
    "use_external_stickers": "Allows members to use stickers from other servers, if they're a Discord Nitro member.",
    "mention_everyone": "Allows members to use @everyone or @here, and to @mention all roles even when a role's own mention permission is disabled.",
    "manage_messages": "Allows members to delete messages by other members or pin any message.",
    "pin_messages": "Allows members to pin and unpin messages.",
    "bypass_slowmode": "Allows members to send messages without being affected by slowmode rate limits.",
    "manage_threads": "Allows members to rename, delete, archive, and turn on slow mode for threads. They can also view private threads.",
    "read_message_history": "Allows members to read previous messages sent in channels. If disabled, members only see messages sent while they are online.",
    "send_tts_messages": "Allows members to send text-to-speech messages by starting a message with /tts.",
    "send_voice_messages": "Allows members to send voice messages in text channels.",
    "create_polls": "Allows members to create polls.",
    "connect": "Allows members to join voice channels and hear others.",
    "speak": "Allows members to talk in voice channels. If disabled, members are muted until someone with Mute Members un-mutes them.",
    "video": "Allows members to share their video, screen share, or stream a game in this server.",
    "use_soundboard": "Allows members to send sounds from the server soundboard.",
    "use_external_sounds": "Allows members to use sounds from other servers, if they're a Discord Nitro member.",
    "use_voice_activity": "Allows members to speak in voice channels just by talking. If disabled, members must use Push-to-talk.",
    "priority_speaker": "Allows members to be more easily heard in voice channels — others' volume is lowered while they speak.",
    "mute_members": "Allows members to mute other members in voice channels for everyone.",
    "deafen_members": "Allows members to deafen other members in voice channels.",
    "move_members": "Allows members to disconnect or move other members between voice channels the member has access to.",
    "set_voice_channel_status": "Allows members to create and edit voice channel status.",
    "use_application_commands": "Allows members to use commands from applications, including slash and context-menu commands.",
    "use_activities": "Allows members to use Activities in this server.",
    "use_external_apps": "Allows members to use external apps' responses in this server.",
    "create_events": "Allows members to create events.",
    "manage_events": "Allows members to edit and cancel events.",
    "administrator": "Members with this permission have every permission and also bypass all channel-specific permissions. This is a dangerous permission to grant.",
    "request_to_speak": "Allows members to request to speak in Stage channels.",
}


_NITRO_TIERS = [
    # tier_key, upload_mb, char_limit, anim_emoji_ext, custom_emoji_ext, banner, slots
    ("none", 10, 2000, 0, 0, 0, 0),
    ("basic", 50, 2000, 0, 0, 0, 0),
    ("full", 500, 4000, 1, 1, 1, 2),
]


_BOOST_LEVELS = [
    # level, boosts_required, emoji, sticker, sound, audio_kbps, upload_mb,
    # stream_quality, banner_static, banner_animated, custom_role_icons,
    # vanity_url, animated_server_icon, custom_invite_background
    (0, 0,  50,  5,  8,  64, 10, "720p30",  0, 0, 0, 0, 0, 0),
    (1, 2,  100, 15, 24, 128, 10, "720p60",  0, 0, 0, 0, 1, 1),
    (2, 7,  150, 30, 36, 256, 50, "1080p60", 1, 0, 1, 0, 1, 1),
    (3, 14, 250, 60, 48, 384, 100, "1080p60", 1, 1, 1, 1, 1, 1),
]


def upgrade() -> None:
    permissions_t = table(
        "permissions",
        column("id", Integer),
        column("key", String),
        column("category", String),
        column("bit_position", Integer),
        column("description", Text),
    )
    op.bulk_insert(
        permissions_t,
        [
            {
                "id": idx + 1,
                "key": key,
                "category": category,
                "bit_position": idx,
                "description": _PERMISSION_DESCRIPTIONS.get(
                    key, key.replace("_", " ").title()
                ),
            }
            for idx, (key, category) in enumerate(_PERMISSIONS)
        ],
    )

    nitro_t = table(
        "nitro_tiers",
        column("tier_key", String),
        column("file_upload_limit_mb", Integer),
        column("message_char_limit", Integer),
        column("animated_emoji_external", Integer),
        column("custom_emoji_external", Integer),
        column("banner_allowed", Integer),
        column("boost_slots", Integer),
    )
    op.bulk_insert(
        nitro_t,
        [
            {
                "tier_key": tier,
                "file_upload_limit_mb": mb,
                "message_char_limit": chars,
                "animated_emoji_external": anim,
                "custom_emoji_external": cext,
                "banner_allowed": banner,
                "boost_slots": slots,
            }
            for tier, mb, chars, anim, cext, banner, slots in _NITRO_TIERS
        ],
    )

    levels_t = table(
        "server_boost_levels",
        column("level", Integer),
        column("boosts_required", Integer),
        column("emoji_slots", Integer),
        column("sticker_slots", Integer),
        column("soundboard_slots", Integer),
        column("audio_bitrate_kbps", Integer),
        column("upload_limit_mb", Integer),
        column("stream_quality", String),
        column("banner_static", Integer),
        column("banner_animated", Integer),
        column("custom_role_icons", Integer),
        column("vanity_url_allowed", Integer),
        column("animated_server_icon", Integer),
        column("custom_invite_background", Integer),
    )
    op.bulk_insert(
        levels_t,
        [
            {
                "level": lv[0],
                "boosts_required": lv[1],
                "emoji_slots": lv[2],
                "sticker_slots": lv[3],
                "soundboard_slots": lv[4],
                "audio_bitrate_kbps": lv[5],
                "upload_limit_mb": lv[6],
                "stream_quality": lv[7],
                "banner_static": lv[8],
                "banner_animated": lv[9],
                "custom_role_icons": lv[10],
                "vanity_url_allowed": lv[11],
                "animated_server_icon": lv[12],
                "custom_invite_background": lv[13],
            }
            for lv in _BOOST_LEVELS
        ],
    )

    users_t = table(
        "users",
        column("user_id", Integer),
        column("username", String),
        column("display_name", String),
        column("email", String),
        column("password_hash", String),
        column("status", String),
    )
    op.bulk_insert(
        users_t,
        [
            {
                "user_id": 1,
                "username": "naverdo",
                "display_name": "Navi",
                "email": "naverdo@example.com",
                "password_hash": "",
                "status": "online",
            }
        ],
    )


def downgrade() -> None:
    op.execute("DELETE FROM users WHERE user_id = 1")
    op.execute("DELETE FROM server_boost_levels")
    op.execute("DELETE FROM nitro_tiers")
    op.execute("DELETE FROM permissions")
