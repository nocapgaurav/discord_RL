"""Deterministic Discord demo seed.

Creates:
- 5 additional users (Hydra, Aryan, INTELPLAYZ, ispreadhate, spam_user)
- 1 server where the current user (Navi, id=1) is the owner / Admin
- 1 server where Navi is just a regular member (Hydra owns it)
- DM + group-DM channels with messages
- Friends / blocks / pending friend request
- Boost slots (Navi boosts ASRA twice → level 1)
- Custom emojis, invites, an active ban, audit-log breadcrumbs, notifications

All ids, timestamps, and codes are hardcoded so re-running ``pnpm seed`` yields
exactly the same database state.
"""

from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app.models import (
    AuditLog,
    Ban,
    Block,
    Channel,
    ChannelMember,
    ChannelRead,
    CustomEmoji,
    ForumPostTag,
    ForumTag,
    Friend,
    Invite,
    Message,
    MessageAttachment,
    MessageMention,
    Notification,
    PinnedMessage,
    Poll,
    PollAnswer,
    PollVote,
    Reaction,
    Role,
    Server,
    ServerBoost,
    ServerCategory,
    ServerMember,
    SoundboardSound,
    Sticker,
    ThreadMember,
    ThreadMetadata,
    User,
    UserNote,
    UserRole,
    UserSettings,
    VoiceChannel,
)
from app.services import permission_service

# ── Anchor datetimes (all UTC, hardcoded for determinism) ──────────────────
T0 = datetime(2026, 5, 26, 12, 0, 0)        # "now" reference
D1 = datetime(2026, 5, 20, 9, 0, 0)         # ASRA founded
D2 = datetime(2026, 5, 22, 14, 30, 0)       # Gaming Hangout founded
M1 = datetime(2026, 5, 26, 10, 0, 0)        # first morning chat
M2 = datetime(2026, 5, 26, 10, 2, 30)
M3 = datetime(2026, 5, 26, 10, 5, 0)
M4 = datetime(2026, 5, 26, 10, 7, 15)
M5 = datetime(2026, 5, 26, 10, 30, 0)
M6 = datetime(2026, 5, 26, 11, 0, 0)
DM_T1 = datetime(2026, 5, 25, 18, 0, 0)
DM_T2 = datetime(2026, 5, 25, 18, 5, 0)
DM_T3 = datetime(2026, 5, 25, 18, 30, 0)

# Bit position 47 (administrator) per migration 0002_seed_lookups.
ADMINISTRATOR_BIT = 1 << 47

# ── Helpers ────────────────────────────────────────────────────────────────


def _upsert(db: Session, model: type, pk_field: str, pk_value: object, **fields: object) -> object:
    """Idempotent upsert by primary key — re-running seed produces identical rows."""
    existing = db.get(model, pk_value)
    if existing is not None:
        for key, value in fields.items():
            setattr(existing, key, value)
        return existing
    instance = model(**{pk_field: pk_value, **fields})
    db.add(instance)
    return instance


def _seed_upload_image(rel_src: str, dest_name: str) -> str:
    """Copy a committed image into the uploads dir so a seeded attachment renders
    at ``/api/media/<dest_name>`` (the "uploaded directly" media class). Idempotent
    — overwrites on reseed. Returns the media URL regardless so the seed never
    fails if the source asset moves."""
    import shutil

    from app.media import MEDIA_DIR, media_url

    # uploads_dir == <repo_root>/backend/uploads, so the repo root is two levels up.
    repo_root = MEDIA_DIR.parent.parent
    src = repo_root / rel_src
    MEDIA_DIR.mkdir(parents=True, exist_ok=True)
    if src.exists():
        shutil.copyfile(src, MEDIA_DIR / dest_name)
    return media_url(dest_name)


# ── Seeder ─────────────────────────────────────────────────────────────────


def seed_discord_demo(db: Session) -> None:
    print("  → Seeding Discord demo data (2 servers, 6 users, DMs, friends)…")

    # Update the already-seeded current user (migration 0002 created user_id=1).
    navi = db.get(User, 1)
    if navi is None:
        raise RuntimeError("Expected migration 0002 to have seeded user_id=1.")
    navi.username = "naverdo"
    navi.display_name = "Navi"
    navi.email = "naverdo@example.com"
    navi.phone = "+12025550199"
    navi.password_hash = "kP9xZ2vQ8wL4hT1nB6jR5dY3sF7gA0mC"
    # No seeded avatar — the current user starts with the Discord default
    # (Clyde glyph on a per-user color), matching real Discord's "no pfp" state.
    navi.avatar_url = None
    navi.bio = "Building rl_discord."
    navi.pronouns = "they/them"
    navi.status = "online"
    navi.account_created_at = datetime(2017, 3, 14, 9, 0, 0)  # ~9-year-old account

    # Additional users
    _upsert(
        db, User, "user_id", 2,
        username="hydra", display_name="Hydra",
        email="hydra@example.com",
        password_hash="qH3mN7bV2cX5jK8pL1zR4dF6sW9tA0gY",
        status="online",
        bio="Server admin of Gaming Hangout.",
        account_created_at=datetime(2020, 8, 2, 14, 0, 0),
    )
    _upsert(
        db, User, "user_id", 3,
        username="aryan", display_name="Aryan",
        email="aryan@example.com",
        password_hash="aL6pK2fN8sB4mR3tH7vZ9cQ1jD5xW0yE",
        status="idle",
        bio="Engineering @ ASRA.",
        account_created_at=datetime(2019, 1, 20, 10, 30, 0),
    )
    _upsert(
        db, User, "user_id", 4,
        username="intelplayz", display_name="INTELPLAYZ",
        email="intelplayz@example.com",
        password_hash="iN9cV4dQ7gM2sP5rT0fX8bH6jZ1lY3wK",
        status="dnd",
        account_created_at=datetime(2019, 6, 10, 18, 0, 0),
    )
    _upsert(
        db, User, "user_id", 5,
        username="ispreadhate", display_name="ispreadhate",
        email="ispreadhate@example.com",
        password_hash="hY1xR8tM4nP6bV2zL5kF9jQ7cW3sD0gA",
        status="offline",
        account_created_at=datetime(2024, 9, 1, 12, 0, 0),
    )
    _upsert(
        db, User, "user_id", 6,
        username="spam_user_99", display_name="Spam User",
        email="spam@example.com",
        password_hash="sP5gQ1mL7vC3hN9bK4dT2xZ8jR6fW0yA",
        status="offline",
        account_created_at=datetime(2026, 5, 20, 8, 0, 0),  # brand-new (spam) account
    )
    # Extra users used only as ban targets so the two servers' ban lists are
    # fully distinct (4 entries each). Not added to any guild's member list.
    _upsert(
        db, User, "user_id", 7,
        username="lagswitch_lance", display_name="Lance",
        email="lance@example.com",
        password_hash="ZqT8wK4pL1nB6jR5dY3sF7gA0mC2vX9h",
        status="offline",
        account_created_at=datetime(2022, 2, 2, 0, 0, 0),
    )
    _upsert(
        db, User, "user_id", 8,
        username="phisher_phelps", display_name="Phelps",
        email="phelps@example.com",
        password_hash="bP3rT0fX8bH6jZ1lY3wK9cV4dQ7gM2sQ",
        status="offline",
        account_created_at=datetime(2023, 7, 7, 0, 0, 0),
    )
    _upsert(
        db, User, "user_id", 9,
        username="zalgo_terms", display_name="zalgo",
        email="zalgo@example.com",
        password_hash="vM4nP6bV2zL5kF9jQ7cW3sD0gAhY1xR8",
        status="offline",
        account_created_at=datetime(2021, 11, 11, 0, 0, 0),
    )
    _upsert(
        db, User, "user_id", 16,
        username="nft_pump99", display_name="NFT Pump",
        email="nftpump@example.com",
        password_hash="cN9bK4dT2xZ8jR6fW0yAsP5gQ1mL7vL3",
        status="offline",
        account_created_at=datetime(2026, 4, 1, 0, 0, 0),
    )
    _upsert(
        db, User, "user_id", 17,
        username="dropship_dan", display_name="Dan",
        email="dan@example.com",
        password_hash="dH3mN7bV2cX5jK8pL1zR4dF6sW9tA0gY",
        status="offline",
        account_created_at=datetime(2025, 1, 15, 0, 0, 0),
    )
    _upsert(
        db, User, "user_id", 18,
        username="doxx_diana", display_name="diana",
        email="diana@example.com",
        password_hash="eL6pK2fN8sB4mR3tH7vZ9cQ1jD5xW0yE",
        status="offline",
        account_created_at=datetime(2023, 3, 3, 0, 0, 0),
    )

    # User settings row for Navi (auto-created on first GET otherwise).
    _upsert(
        db, UserSettings, "user_id", 1,
        theme="dark", app_icon="blurple",
        streamer_mode_enabled=0, desktop_notifications=1,
    )

    # ── Server 1: ASRA AI Labs (Navi = owner / Admin) ──────────────────────
    _upsert(
        db, Server, "server_id", 1,
        name="ASRA AI Labs", owner_id=1,
        description="Internal lab server — research, eng, random.",
        verification_level="medium",
        default_message_notifications="mentions",
        explicit_content_filter="disabled",
        preferred_locale="en-US",
        is_community=1, is_discoverable=0,
        boost_count=2, boost_level=1,
        system_channel_id=2,  # #general — default invite landing + system messages
        created_at=D1, updated_at=D1,
    )

    # Categories
    _upsert(db, ServerCategory, "category_id", 1, server_id=1, name="General", position=0)
    _upsert(db, ServerCategory, "category_id", 2, server_id=1, name="Voice Channels", position=1)
    _upsert(db, ServerCategory, "category_id", 3, server_id=1, name="Engineering", position=2)

    # Channels
    _upsert(db, Channel, "channel_id", 1, server_id=1, category_id=1, name="welcome",
            type="text", position=0, topic="Read first.", created_at=D1)
    _upsert(db, Channel, "channel_id", 2, server_id=1, category_id=1, name="general",
            type="text", position=1, topic="General chat.", created_at=D1)
    _upsert(db, Channel, "channel_id", 3, server_id=1, category_id=1, name="announcements",
            type="announcement", position=2, topic="Owner posts only.", created_at=D1)
    _upsert(db, Channel, "channel_id", 4, server_id=1, category_id=1, name="random",
            type="text", position=3, created_at=D1)
    _upsert(db, Channel, "channel_id", 5, server_id=1, category_id=2, name="General Voice",
            type="voice", position=0, created_at=D1)
    _upsert(db, VoiceChannel, "channel_id", 5, bitrate=128000, user_limit=0)
    _upsert(db, Channel, "channel_id", 6, server_id=1, category_id=2, name="Standup",
            type="voice", position=1, created_at=D1)
    _upsert(db, VoiceChannel, "channel_id", 6, bitrate=128000, user_limit=10)
    _upsert(db, Channel, "channel_id", 7, server_id=1, category_id=3, name="engineering",
            type="text", position=0, topic="Eng-only discussion.", created_at=D1)
    _upsert(db, Channel, "channel_id", 8, server_id=1, category_id=3, name="help-forum",
            type="forum", position=1, topic="Ask anything.", created_at=D1)

    # Roles
    _upsert(db, Role, "role_id", 1, server_id=1, name="@everyone", color=0,
            position=0, is_default=1, hoist=0, mentionable=0,
            permissions_bits=str(permission_service.default_everyone_bits(db)),
            created_at=D1)
    _upsert(db, Role, "role_id", 2, server_id=1, name="Admin",
            color=0x5865F2, position=10, is_default=0, hoist=1, mentionable=1,
            permissions_bits=str(ADMINISTRATOR_BIT), created_at=D1)
    _upsert(db, Role, "role_id", 3, server_id=1, name="Engineer",
            color=0x9B59B6, position=5, is_default=0, hoist=1, mentionable=1,
            permissions_bits="0", created_at=D1)

    # Members in ASRA: Navi (owner), Aryan, INTELPLAYZ. Realistic join order —
    # the owner joins at founding (D1), the others trickle in over the next two
    # days, so the Members table's default "newest join first" sort reads
    # INTELPLAYZ → aryan → Navi. last_seen_at drives the Prune dialog (default
    # 7-day threshold): aryan + intelplayz are stale (last seen >7d ago, but
    # after they joined), naverdo is active.
    _upsert(db, ServerMember, "member_id", 1, server_id=1, user_id=1,
            nickname="Navi", joined_at=D1, join_method="manual",
            last_seen_at=datetime(2026, 6, 1, 9, 0, 0))
    _upsert(db, ServerMember, "member_id", 2, server_id=1, user_id=3,
            nickname="aryan", joined_at=datetime(2026, 5, 21, 16, 45, 0),
            join_method="invite_code",
            join_source_id="4679AjcF", last_seen_at=datetime(2026, 5, 23, 12, 0, 0))
    _upsert(db, ServerMember, "member_id", 3, server_id=1, user_id=4,
            nickname=None, joined_at=datetime(2026, 5, 22, 21, 10, 0),
            join_method="invite_code",
            join_source_id="bw5utWpr", last_seen_at=datetime(2026, 5, 24, 12, 0, 0))

    # Role assignments
    _upsert(db, UserRole, "user_id", (1, 2), user_id=1, role_id=2, server_id=1,
            assigned_at=D1)
    _upsert(db, UserRole, "user_id", (3, 3), user_id=3, role_id=3, server_id=1,
            assigned_at=D1)

    # Boosts: Navi has 2 Nitro slots, both applied to ASRA → boost_level=1
    _upsert(db, ServerBoost, "boost_id", 1, server_id=1, user_id=1, slot_index=1,
            is_active=1, started_at=D1)
    _upsert(db, ServerBoost, "boost_id", 2, server_id=1, user_id=1, slot_index=2,
            is_active=1, started_at=D1)

    # Custom emojis — ASRA
    _upsert(db, CustomEmoji, "emoji_id", 1, server_id=1, name="asra_smile",
            image_url="/emoji/svg/1f60a.svg", uploader_id=1,
            is_animated=0, available=1, created_at=D1)
    _upsert(db, CustomEmoji, "emoji_id", 2, server_id=1, name="party_blob",
            image_url="/emoji/svg/1f389.svg", uploader_id=1,
            is_animated=1, available=1, created_at=D1)
    _upsert(db, CustomEmoji, "emoji_id", 3, server_id=1, name="thinking",
            image_url="/emoji/svg/1f914.svg", uploader_id=1,
            is_animated=0, available=1, created_at=D1)
    _upsert(db, CustomEmoji, "emoji_id", 4, server_id=1, name="rocket",
            image_url="/emoji/svg/1f680.svg", uploader_id=3,
            is_animated=0, available=1, created_at=D1)
    _upsert(db, CustomEmoji, "emoji_id", 5, server_id=1, name="fire",
            image_url="/emoji/svg/1f525.svg", uploader_id=1,
            is_animated=0, available=1, created_at=D1)

    # Stickers — ASRA
    _upsert(db, Sticker, "sticker_id", 1, server_id=1, name="tada",
            description="celebration", tags="party,celebrate",
            format_type="png", type="guild",
            asset_url="/stickers/818596923887583302.png", uploader_id=1,
            available=1, sort_value=1, created_at=D1)
    _upsert(db, Sticker, "sticker_id", 2, server_id=1, name="thumbs_up",
            description="approval", tags="thumbs,yes,ok",
            format_type="png", type="guild",
            asset_url="/stickers/818596976521248819.png", uploader_id=1,
            available=1, sort_value=2, created_at=D1)
    _upsert(db, Sticker, "sticker_id", 3, server_id=1, name="heart",
            description="love", tags="love,heart",
            format_type="png", type="guild",
            asset_url="/stickers/818597244017049652.png", uploader_id=3,
            available=1, sort_value=3, created_at=D1)
    _upsert(db, Sticker, "sticker_id", 4, server_id=1, name="laugh",
            description="laughter", tags="lol,haha",
            format_type="png", type="guild",
            asset_url="/stickers/818597355619483688.png", uploader_id=1,
            available=1, sort_value=4, created_at=D1)
    _upsert(db, Sticker, "sticker_id", 5, server_id=1, name="cool",
            description="cool", tags="cool,sunglasses",
            format_type="png", type="guild",
            asset_url="/stickers/1228092333061443654.png", uploader_id=1,
            available=1, sort_value=5, created_at=D1)

    # Soundboard sounds — ASRA
    _upsert(db, SoundboardSound, "sound_id", 1, server_id=1, name="tada",
            sound_url="/sounds/tada.mp3", volume=1.0, emoji="🎉",
            uploader_id=1, available=1, created_at=D1)
    _upsert(db, SoundboardSound, "sound_id", 2, server_id=1, name="applause",
            sound_url="/sounds/applause.mp3", volume=1.0, emoji="👏",
            uploader_id=1, available=1, created_at=D1)
    _upsert(db, SoundboardSound, "sound_id", 3, server_id=1, name="flushed",
            sound_url="/sounds/flushed.mp3", volume=1.0, emoji="😳",
            uploader_id=1, available=1, created_at=D1)
    _upsert(db, SoundboardSound, "sound_id", 4, server_id=1, name="frowning",
            sound_url="/sounds/frowning.mp3", volume=1.0, emoji="☹️",
            uploader_id=1, available=1, created_at=D1)

    # Invites — one perpetual link plus a couple of expiring ones so the
    # server-settings Invites table renders a populated live countdown. Expiry
    # is computed relative to seed-run time so the countdown is always "live".
    _seed_now = datetime.utcnow()
    _upsert(db, Invite, "invite_id", 1, code="ASRALAB1", server_id=1, channel_id=2,
            inviter_id=1, uses=2, max_uses=0, temporary=0, created_at=D1)
    _upsert(db, Invite, "invite_id", 3, code="4679AjcF", server_id=1, channel_id=2,
            inviter_id=2, uses=0, max_uses=0, temporary=0, max_age_secs=345600,
            expires_at=_seed_now + timedelta(seconds=345600), created_at=_seed_now)
    _upsert(db, Invite, "invite_id", 4, code="bw5utWpr", server_id=1, channel_id=2,
            inviter_id=4, uses=0, max_uses=0, temporary=0, max_age_secs=453600,
            expires_at=_seed_now + timedelta(seconds=453600), created_at=_seed_now)

    # ── Messages in #general (channel 2) ───────────────────────────────────
    _upsert(db, Message, "message_id", 1, channel_id=2, user_id=1,
            content="Welcome to **ASRA AI Labs**! 🎉 Pinned for new members.",
            message_type="default", is_pinned=1, pinned_at=M1, created_at=M1)
    _upsert(db, PinnedMessage, "channel_id", (2, 1), channel_id=2, message_id=1,
            pinned_by=1, pinned_at=M1)
    _upsert(db, Message, "message_id", 2, channel_id=2, user_id=3,
            content="Hey everyone, great to be here!", created_at=M2)
    _upsert(db, Message, "message_id", 3, channel_id=2, user_id=1,
            content="<@3> Welcome aboard 🚀", reply_to_message_id=2,
            message_type="reply", created_at=M3)
    _upsert(db, Message, "message_id", 4, channel_id=2, user_id=3,
            content="Thanks!", reply_to_message_id=3,
            message_type="reply", created_at=M4)
    _upsert(db, Message, "message_id", 5, channel_id=2, user_id=4,
            content="When is the next standup?", created_at=M5)
    _upsert(db, Message, "message_id", 6, channel_id=2, user_id=1,
            content="Tomorrow 10am sharp.", created_at=M6)

    # Eng channel — has an @-mention so the unread badge appears
    _upsert(db, Message, "message_id", 7, channel_id=7, user_id=3,
            content="<@1> reviewed the embedding pipeline, LGTM.", created_at=M5)

    # ── Unread messages for notification testing ────────────────────────────
    # These all land AFTER the current user's last-read marker (msg 6 in
    # #general, msg 7 in #engineering), so they are genuinely unread — the
    # inbox surfaces them and the channel shows the red "NEW" divider above
    # the first one. Notification rows pointing at the mentions/replies are
    # seeded in the Notifications block below.
    U1 = datetime(2026, 5, 26, 11, 40, 0)  # after #general msg 6 (M6=11:00)
    U2 = datetime(2026, 5, 26, 11, 42, 0)
    U3 = datetime(2026, 5, 26, 11, 45, 0)
    U4 = datetime(2026, 5, 26, 11, 48, 0)
    U5 = datetime(2026, 5, 26, 11, 50, 0)  # after #engineering msg 7 (M5=10:30)
    U6 = datetime(2026, 5, 26, 11, 52, 0)
    U7 = datetime(2026, 5, 26, 11, 54, 0)
    U8 = datetime(2026, 5, 26, 11, 56, 0)

    # #general (channel 2) — unread chat, a direct @-mention, and a reply to
    # one of the current user's messages.
    _upsert(db, Message, "message_id", 80, channel_id=2, user_id=3,
            content="Anyone free to pair on the retriever bug?", created_at=U1)
    _upsert(db, Message, "message_id", 81, channel_id=2, user_id=4,
            content="<@1> can you take a look when you're back?",
            created_at=U2)
    _upsert(db, Message, "message_id", 82, channel_id=2, user_id=3,
            content="Thanks for the standup note <@1> 🙏",
            reply_to_message_id=6, message_type="reply", created_at=U3)

    # #engineering (channel 7) — another mention + a follow-up.
    _upsert(db, Message, "message_id", 85, channel_id=7, user_id=4,
            content="<@1> merged the index migration, deploying now.",
            created_at=U4)
    _upsert(db, Message, "message_id", 86, channel_id=7, user_id=3,
            content="🚀🚀", reply_to_message_id=85, message_type="reply",
            created_at=U5)
    # A couple more #engineering messages, incl. a role mention + a user mention
    # between two members (resolves via the guild member lookup in-channel).
    _upsert(db, Message, "message_id", 87, channel_id=7, user_id=1,
            content="<@&2> heads up — freezing the index schema after this deploy.",
            created_at=U6)
    _upsert(db, Message, "message_id", 88, channel_id=7, user_id=4,
            content="ack. <@3> can you double-check the migration order?",
            created_at=U7)
    _upsert(db, Message, "message_id", 89, channel_id=7, user_id=3,
            content="on it 👍", reply_to_message_id=88, message_type="reply",
            created_at=U8)

    # A reaction on one of the current user's messages → reaction notification.
    _upsert(db, Reaction, "reaction_id", 10, message_id=6, user_id=4,
            unicode_emoji="👍", created_at=U1)

    # Reactions on the welcome message
    _upsert(db, Reaction, "reaction_id", 1, message_id=1, user_id=3,
            unicode_emoji="🎉", created_at=M2)
    _upsert(db, Reaction, "reaction_id", 2, message_id=1, user_id=4,
            unicode_emoji="🎉", created_at=M2)
    _upsert(db, Reaction, "reaction_id", 3, message_id=1, user_id=4,
            custom_emoji_id=1, created_at=M2)

    # Navi has read messages 1-6 in #general; everything after (80-82, incl. two
    # @-mentions) is unread. The NEW divider in MessageList anchors on the first
    # message newer than last_read_message_id, and #general surfaces in the Inbox
    # Unreads/Mentions tabs alongside #engineering.
    _upsert(db, ChannelRead, "user_id", (1, 2), user_id=1, channel_id=2,
            last_read_message_id=6, mention_count=2, updated_at=M6)
    # #engineering: msg 7 (direct <@1>) + msg 101 (role @Admin) both unread → 2 mentions.
    _upsert(db, ChannelRead, "user_id", (1, 7), user_id=1, channel_id=7,
            last_read_message_id=None, mention_count=2, updated_at=M5)

    # ── Server 2: Gaming Hangout (Hydra = owner; Navi = plain member) ──────
    _upsert(
        db, Server, "server_id", 2,
        name="Gaming Hangout", owner_id=2,
        description="Casual games + voice chat.",
        verification_level="low",
        default_message_notifications="all",
        explicit_content_filter="members_without_roles",
        preferred_locale="en-US",
        is_community=0, is_discoverable=1,
        boost_count=0, boost_level=0,
        system_channel_id=9,  # #general — default invite landing + system messages
        created_at=D2, updated_at=D2,
    )

    _upsert(db, ServerCategory, "category_id", 4, server_id=2, name="Text", position=0)
    _upsert(db, ServerCategory, "category_id", 5, server_id=2, name="Voice", position=1)

    _upsert(db, Channel, "channel_id", 9, server_id=2, category_id=4, name="general",
            type="text", position=0, topic="Lobby.", created_at=D2)
    _upsert(db, Channel, "channel_id", 10, server_id=2, category_id=4, name="game-chat",
            type="text", position=1, topic="LFG, scores, screenshots.", created_at=D2)
    _upsert(db, Channel, "channel_id", 11, server_id=2, category_id=5, name="General Voice",
            type="voice", position=0, created_at=D2)
    _upsert(db, VoiceChannel, "channel_id", 11, bitrate=64000, user_limit=0)
    _upsert(db, Channel, "channel_id", 12, server_id=2, category_id=5, name="Squad",
            type="voice", position=1, created_at=D2)
    _upsert(db, VoiceChannel, "channel_id", 12, bitrate=64000, user_limit=5)

    # Roles
    _upsert(db, Role, "role_id", 4, server_id=2, name="@everyone", color=0,
            position=0, is_default=1, hoist=0, mentionable=0,
            permissions_bits=str(permission_service.default_everyone_bits(db)),
            created_at=D2)
    _upsert(db, Role, "role_id", 5, server_id=2, name="Moderator",
            color=0xE67E22, position=5, is_default=0, hoist=1, mentionable=1,
            permissions_bits="0", created_at=D2)
    _upsert(db, Role, "role_id", 6, server_id=2, name="Gamer",
            color=0x2ECC71, position=1, is_default=0, hoist=0, mentionable=1,
            permissions_bits="0", created_at=D2)

    # Members (Hydra = owner, joins first at founding; Navi joined LATE — not an
    # admin here). All recently active. Staggered joins keep the owner strictly
    # first in the "newest join first" sort.
    _upsert(db, ServerMember, "member_id", 4, server_id=2, user_id=2,
            nickname="Hydra", joined_at=D2, join_method="manual",
            last_seen_at=datetime(2026, 5, 31, 20, 0, 0))
    _upsert(db, ServerMember, "member_id", 5, server_id=2, user_id=1,
            nickname=None, joined_at=datetime(2026, 5, 26, 18, 0, 0),
            join_method="invite_code", join_source_id="GAMINGHQ",
            last_seen_at=datetime(2026, 6, 1, 11, 0, 0))
    _upsert(db, ServerMember, "member_id", 6, server_id=2, user_id=3,
            nickname=None, joined_at=datetime(2026, 5, 23, 9, 0, 0), join_method="vanity",
            last_seen_at=datetime(2026, 5, 30, 9, 0, 0))
    _upsert(db, ServerMember, "member_id", 7, server_id=2, user_id=4,
            nickname=None, joined_at=datetime(2026, 5, 24, 9, 0, 0), join_method="vanity",
            last_seen_at=datetime(2026, 5, 29, 9, 0, 0))

    # Hydra holds Moderator; Navi only has @everyone here.
    _upsert(db, UserRole, "user_id", (2, 5), user_id=2, role_id=5, server_id=2,
            assigned_at=D2)
    _upsert(db, UserRole, "user_id", (3, 6), user_id=3, role_id=6, server_id=2,
            assigned_at=D2)
    _upsert(db, UserRole, "user_id", (4, 6), user_id=4, role_id=6, server_id=2,
            assigned_at=D2)

    # Active ban on ispreadhate on Hydra's server (matches scope-doc image7).
    _upsert(db, Ban, "ban_id", 1, server_id=2, user_id=5, banned_by=2,
            reason="Hate speech in #game-chat.", delete_message_seconds=86400,
            banned_at=datetime(2026, 5, 24, 12, 0, 0))

    # Navi's owned server (server_id=1) — 4 distinct ban targets so Server
    # Settings → Bans demonstrates the populated-list state out of the box.
    _upsert(db, Ban, "ban_id", 2, server_id=1, user_id=7, banned_by=1,
            reason="Repeated harassment of members in #general.",
            delete_message_seconds=86400,
            banned_at=datetime(2026, 5, 18, 9, 30, 0))
    _upsert(db, Ban, "ban_id", 3, server_id=1, user_id=8, banned_by=1,
            reason="Phishing links sent through DMs to server members.",
            delete_message_seconds=604800,
            banned_at=datetime(2026, 5, 21, 14, 5, 0))
    _upsert(db, Ban, "ban_id", 4, server_id=1, user_id=9, banned_by=1,
            reason="Coordinated raid-bait targeting other servers.",
            delete_message_seconds=0,
            banned_at=datetime(2026, 5, 24, 23, 47, 0))
    _upsert(db, Ban, "ban_id", 5, server_id=1, user_id=16, banned_by=1,
            reason=None,
            delete_message_seconds=0,
            banned_at=datetime(2026, 5, 27, 11, 18, 0))

    # Hydra's "Gaming Hangout" (server_id=2) — 3 additional distinct ban
    # targets alongside the existing ispreadhate ban (ban_id=1).
    _upsert(db, Ban, "ban_id", 6, server_id=2, user_id=17, banned_by=2,
            reason="Dropshipping promotion after repeated warnings.",
            delete_message_seconds=86400,
            banned_at=datetime(2026, 5, 17, 16, 40, 0))
    _upsert(db, Ban, "ban_id", 7, server_id=2, user_id=18, banned_by=2,
            reason="Posting private personal info about another member.",
            delete_message_seconds=604800,
            banned_at=datetime(2026, 5, 20, 8, 22, 0))
    _upsert(db, Ban, "ban_id", 8, server_id=2, user_id=6, banned_by=2,
            reason="Spam across voice channels and #lobby.",
            delete_message_seconds=86400,
            banned_at=datetime(2026, 5, 26, 19, 55, 0))

    # Custom emojis — Gaming Hangout
    _upsert(db, CustomEmoji, "emoji_id", 6, server_id=2, name="gg",
            image_url="/emoji/svg/1f3ae.svg", uploader_id=2,
            is_animated=0, available=1, created_at=D2)
    _upsert(db, CustomEmoji, "emoji_id", 7, server_id=2, name="trophy",
            image_url="/emoji/svg/1f3c6.svg", uploader_id=2,
            is_animated=0, available=1, created_at=D2)
    _upsert(db, CustomEmoji, "emoji_id", 8, server_id=2, name="boom",
            image_url="/emoji/svg/1f4a5.svg", uploader_id=4,
            is_animated=0, available=1, created_at=D2)
    _upsert(db, CustomEmoji, "emoji_id", 9, server_id=2, name="skull",
            image_url="/emoji/svg/1f480.svg", uploader_id=2,
            is_animated=0, available=1, created_at=D2)

    # Stickers — Gaming Hangout
    _upsert(db, Sticker, "sticker_id", 6, server_id=2, name="poggers",
            description="hype", tags="hype,wow",
            format_type="png", type="guild",
            asset_url="/stickers/818596923887583302.png", uploader_id=2,
            available=1, sort_value=1, created_at=D2)
    _upsert(db, Sticker, "sticker_id", 7, server_id=2, name="gg_ez",
            description="good game", tags="gg,gameover",
            format_type="png", type="guild",
            asset_url="/stickers/818596976521248819.png", uploader_id=2,
            available=1, sort_value=2, created_at=D2)
    _upsert(db, Sticker, "sticker_id", 8, server_id=2, name="rage",
            description="anger", tags="rage,mad",
            format_type="png", type="guild",
            asset_url="/stickers/818597244017049652.png", uploader_id=4,
            available=1, sort_value=3, created_at=D2)

    # Soundboard sounds — Gaming Hangout
    _upsert(db, SoundboardSound, "sound_id", 5, server_id=2, name="airhorn",
            sound_url="/sounds/airhorn.mp3", volume=0.8, emoji="📢",
            uploader_id=2, available=1, created_at=D2)
    _upsert(db, SoundboardSound, "sound_id", 6, server_id=2, name="victory",
            sound_url="/sounds/victory.mp3", volume=1.0, emoji="🏆",
            uploader_id=2, available=1, created_at=D2)
    _upsert(db, SoundboardSound, "sound_id", 7, server_id=2, name="bruh",
            sound_url="/sounds/bruh.mp3", volume=1.0, emoji="💀",
            uploader_id=4, available=1, created_at=D2)

    # Invites for Gaming Hangout
    _upsert(db, Invite, "invite_id", 2, code="GAMINGHQ", server_id=2, channel_id=9,
            inviter_id=2, uses=4, max_uses=0, temporary=0,
            created_at=D2)
    _upsert(db, Invite, "invite_id", 5, code="eFzDZjRjuF", server_id=2, channel_id=9,
            inviter_id=3, uses=1, max_uses=10, temporary=0, max_age_secs=86400,
            expires_at=datetime.utcnow() + timedelta(seconds=86400), created_at=datetime.utcnow())

    # A few messages in Gaming Hangout #general
    _upsert(db, Message, "message_id", 8, channel_id=9, user_id=2,
            content="Welcome to Gaming Hangout! Ping a mod if you need anything.",
            is_pinned=1, pinned_at=D2, created_at=D2)
    _upsert(db, PinnedMessage, "channel_id", (9, 8), channel_id=9, message_id=8,
            pinned_by=2, pinned_at=D2)
    _upsert(db, Message, "message_id", 9, channel_id=9, user_id=1,
            content="thanks for the invite", created_at=datetime(2026, 5, 24, 18, 5, 0))
    _upsert(db, Message, "message_id", 10, channel_id=9, user_id=2,
            content="np, glad to have you here", created_at=datetime(2026, 5, 24, 18, 6, 0))
    _upsert(db, Message, "message_id", 11, channel_id=10, user_id=4,
            content="anyone up for Valorant tonight?", created_at=datetime(2026, 5, 25, 20, 0, 0))

    # ── Inbox demo enrichment ───────────────────────────────────────────────
    # Populates the TopBar Inbox (Unreads + Mentions) with realistic sources:
    #   • ASRA #announcements — an @everyone broadcast (Mentions @everyone case).
    #   • ASRA #engineering    — a role mention of @Admin (Navi holds it →
    #                            "include role mentions" filter case) on top of
    #                            the existing direct <@1> mention (msg 7).
    #   • Gaming #game-chat    — a direct <@1> mention from another server.
    #   • Gaming #general      — a plain unread (no mention) source.
    # All authored by *other* users so they surface in Navi's inbox; message ids
    # use the 100+ range to avoid colliding with the chat / system / poll ids.
    IB_ANNOUNCE = datetime(2026, 5, 26, 11, 45, 0)
    IB_ENG = datetime(2026, 5, 26, 11, 50, 0)
    IB_GAME_MENTION = datetime(2026, 5, 25, 20, 30, 0)
    IB_GAME_GENERAL = datetime(2026, 5, 26, 9, 0, 0)

    # NOTE: message ids 110-113 (not 100-103) — main's forum seed already uses
    # the 100-106 range, so the inbox demo messages live above it to avoid a PK
    # collision after merging main.
    # @everyone announcement in ASRA #announcements (channel 3), by aryan.
    _upsert(db, Message, "message_id", 110, channel_id=3, user_id=3,
            content="@everyone Big release ships Friday 🚀 — full notes in #engineering. "
                    "Read before EOD.",
            message_type="default", mentions_everyone=1, created_at=IB_ANNOUNCE)
    _upsert(db, MessageMention, "message_id", (110, "everyone", None),
            message_id=110, kind="everyone", ref_id=None)
    _upsert(db, Reaction, "reaction_id", 4, message_id=110, user_id=4,
            unicode_emoji="🎉", created_at=IB_ANNOUNCE)
    _upsert(db, Reaction, "reaction_id", 5, message_id=110, user_id=1,
            unicode_emoji="🚀", created_at=IB_ANNOUNCE)

    # Role mention of @Admin (role 2, held by Navi) in ASRA #engineering (channel 7).
    _upsert(db, Message, "message_id", 111, channel_id=7, user_id=3,
            content="<@&2> can someone approve the deploy when you get a sec?",
            message_type="default", created_at=IB_ENG)
    _upsert(db, MessageMention, "message_id", (111, "role", 2),
            message_id=111, kind="role", ref_id=2)
    # Keep the existing direct mention row (msg 7) intact + record its mention row.
    _upsert(db, MessageMention, "message_id", (7, "user", 1),
            message_id=7, kind="user", ref_id=1)

    # Direct <@1> mention in Gaming Hangout #game-chat (channel 10), by INTELPLAYZ.
    _upsert(db, Message, "message_id", 112, channel_id=10, user_id=4,
            content="<@1> you joining the scrim tonight? need a fifth 👀",
            message_type="default", created_at=IB_GAME_MENTION)
    _upsert(db, MessageMention, "message_id", (112, "user", 1),
            message_id=112, kind="user", ref_id=1)

    # Plain unread (no mention) in Gaming Hangout #general (channel 9), by Hydra.
    _upsert(db, Message, "message_id", 113, channel_id=9, user_id=2,
            content="gg last night everyone — new tournament bracket is up, check it out",
            message_type="default", created_at=IB_GAME_GENERAL)

    # Read watermarks for the new sources (Navi has NOT read these).
    #   #announcements: 1 unread, 1 mention (@everyone).
    _upsert(db, ChannelRead, "user_id", (1, 3), user_id=1, channel_id=3,
            last_read_message_id=None, mention_count=1, updated_at=IB_ANNOUNCE)
    #   #game-chat: read through the old msg 11, so only the fresh mention (102)
    #   is unread → 1 unread, 1 mention.
    _upsert(db, ChannelRead, "user_id", (1, 10), user_id=1, channel_id=10,
            last_read_message_id=11, mention_count=1, updated_at=IB_GAME_MENTION)
    #   Gaming #general: read through the join notices (73), so only msg 103 is
    #   unread → 1 unread, 0 mentions.
    _upsert(db, ChannelRead, "user_id", (1, 9), user_id=1, channel_id=9,
            last_read_message_id=73, mention_count=0, updated_at=IB_GAME_GENERAL)
    #   #engineering's watermark (msg 7 + 101 mentions) is set with the other
    #   ASRA reads above (channel 7, mention_count=2).

    # ── DMs ────────────────────────────────────────────────────────────────
    # 1-on-1: Navi ↔ Hydra
    _upsert(db, Channel, "channel_id", 13, server_id=None, category_id=None,
            name=None, type="dm", position=0, created_at=DM_T1)
    _upsert(db, ChannelMember, "channel_id", (13, 1), channel_id=13, user_id=1,
            joined_at=DM_T1)
    _upsert(db, ChannelMember, "channel_id", (13, 2), channel_id=13, user_id=2,
            joined_at=DM_T1)
    _upsert(db, Message, "message_id", 12, channel_id=13, user_id=1,
            content="hey, can you check the gaming hangout invite?", created_at=DM_T1)
    _upsert(db, Message, "message_id", 13, channel_id=13, user_id=2,
            content="sent — code GAMINGHQ", created_at=DM_T2)

    # Group DM: Navi + Hydra + Aryan — the current user (1) owns this one, so the
    # member-list right-click shows the owner shape (Remove From Group / Make
    # Group Owner on the other members).
    _upsert(db, Channel, "channel_id", 14, server_id=None, category_id=None,
            name="Friday plans", type="group_dm", position=0, owner_id=1,
            created_at=DM_T3)
    _upsert(db, ChannelMember, "channel_id", (14, 1), channel_id=14, user_id=1,
            joined_at=DM_T3)
    _upsert(db, ChannelMember, "channel_id", (14, 2), channel_id=14, user_id=2,
            joined_at=DM_T3)
    _upsert(db, ChannelMember, "channel_id", (14, 3), channel_id=14, user_id=3,
            joined_at=DM_T3)
    _upsert(db, Message, "message_id", 14, channel_id=14, user_id=1,
            content="movie night friday?", created_at=DM_T3)
    _upsert(db, Message, "message_id", 15, channel_id=14, user_id=3,
            content="i'm in", created_at=datetime(2026, 5, 25, 18, 35, 0))

    # Group DM: owned by Hydra (user 2), NOT the current user. The current user
    # (1) is just a member here, so the member-list right-click shows the
    # member shape: no owner-only rows, and right-clicking the owner (Hydra)
    # shows the "right-click the group owner" shape. Aryan (3) is a friend;
    # INTELPLAYZ (4) is NOT a friend (drives the non-friend menu shape).
    DM_T4 = datetime(2026, 5, 27, 20, 0, 0)
    _upsert(db, Channel, "channel_id", 24, server_id=None, category_id=None,
            name="Weekend Squad", type="group_dm", position=0, owner_id=2,
            created_at=DM_T4)
    _upsert(db, ChannelMember, "channel_id", (24, 2), channel_id=24, user_id=2,
            joined_at=DM_T4)
    _upsert(db, ChannelMember, "channel_id", (24, 1), channel_id=24, user_id=1,
            joined_at=DM_T4)
    _upsert(db, ChannelMember, "channel_id", (24, 3), channel_id=24, user_id=3,
            joined_at=DM_T4)
    _upsert(db, ChannelMember, "channel_id", (24, 4), channel_id=24, user_id=4,
            joined_at=DM_T4)
    _upsert(db, Message, "message_id", 210, channel_id=24, user_id=2,
            content="added everyone — who's around this weekend?", created_at=DM_T4)
    _upsert(db, Message, "message_id", 211, channel_id=24, user_id=4,
            content="count me in", created_at=datetime(2026, 5, 27, 20, 5, 0))

    # ── Unread DM messages for notification testing ─────────────────────────
    # New messages from other users that land AFTER the current user's last-read
    # marker (set below), so the DM sidebar shows an unread/mention badge and the
    # inbox surfaces them. DMs notify on every message (Discord behavior), not
    # only @-mentions.
    DM_U1 = datetime(2026, 5, 26, 9, 0, 0)   # after the 1:1's last msg (DM_T2)
    DM_U2 = datetime(2026, 5, 26, 9, 5, 0)
    DM_U3 = datetime(2026, 5, 26, 9, 10, 0)  # after the group DM's last msg
    # 1:1 (channel 13) — Hydra follows up.
    _upsert(db, Message, "message_id", 90, channel_id=13, user_id=2,
            content="did the invite work for you?", created_at=DM_U1)
    _upsert(db, Message, "message_id", 91, channel_id=13, user_id=2,
            content="ping me when you're online 🙂", created_at=DM_U2)
    # Group DM (channel 14) — plain message (no mention; DMs don't tag).
    _upsert(db, Message, "message_id", 92, channel_id=14, user_id=3,
            content="Hey, you in for friday?", created_at=DM_U3)

    # Read markers: 1:1 read through msg 13 (90, 91 unread); group DM read
    # through msg 15 (92 unread, 1 mention).
    _upsert(db, ChannelRead, "user_id", (1, 13), user_id=1, channel_id=13,
            last_read_message_id=13, mention_count=0, updated_at=DM_T2)
    _upsert(db, ChannelRead, "user_id", (1, 14), user_id=1, channel_id=14,
            last_read_message_id=15, mention_count=1, updated_at=DM_U3)

    # ── Friends / blocks / notes ───────────────────────────────────────────
    # accepted friendships: (1,2), (1,3) — stored with user_id1 < user_id2
    _upsert(db, Friend, "user_id1", (1, 2), user_id1=1, user_id2=2,
            status="accepted", action_user_id=2,
            is_favorite_for_user1=1, is_favorite_for_user2=0,
            created_at=datetime(2026, 5, 10, 9, 0, 0))
    _upsert(db, Friend, "user_id1", (1, 3), user_id1=1, user_id2=3,
            status="accepted", action_user_id=1,
            created_at=datetime(2026, 5, 12, 9, 0, 0))
    # Hydra (2) ↔ Aryan (3) are also friends with each other. Since both are
    # friends with Navi (1), this makes them MUTUAL friends: viewing Hydra's
    # profile surfaces Aryan as a mutual friend, and vice versa — so the
    # popout "N Mutual Friends" facepile is non-empty for the chat users Navi
    # actually clicks on in the server.
    _upsert(db, Friend, "user_id1", (2, 3), user_id1=2, user_id2=3,
            status="accepted", action_user_id=2,
            created_at=datetime(2026, 5, 12, 9, 0, 0))
    # pending — INTELPLAYZ requested Navi
    _upsert(db, Friend, "user_id1", (1, 4), user_id1=1, user_id2=4,
            status="pending", action_user_id=4,
            created_at=datetime(2026, 5, 26, 8, 0, 0))

    # Navi blocked spam_user
    _upsert(db, Block, "blocker_id", (1, 6), blocker_id=1, blocked_id=6,
            created_at=datetime(2026, 5, 20, 11, 0, 0))

    # Private note about INTELPLAYZ
    _upsert(db, UserNote, "author_id", (1, 4), author_id=1, target_id=4,
            note="Met in ASRA invite cohort.",
            updated_at=datetime(2026, 5, 22, 9, 0, 0))

    # ── Notifications ──────────────────────────────────────────────────────
    _upsert(db, Notification, "notification_id", 1, user_id=1, type="mention",
            related_type="message", related_id=7,
            preview_text="aryan: <@1> reviewed the embedding pipeline, LGTM.",
            is_read=0, created_at=M5)
    _upsert(db, Notification, "notification_id", 2, user_id=1, type="friend_request",
            related_type="user", related_id=4,
            preview_text="INTELPLAYZ sent you a friend request",
            is_read=0, created_at=datetime(2026, 5, 26, 8, 0, 0))
    _upsert(db, Notification, "notification_id", 3, user_id=1, type="boost",
            related_type="server", related_id=1,
            preview_text="Your boost on ASRA AI Labs is active",
            is_read=1, created_at=D1)
    # Notifications for the unread #general / #engineering messages seeded above.
    # Clicking these opens the channel, scrolls to the message, and shows the
    # red "NEW" divider above the first unread (the deep-link flow).
    _upsert(db, Notification, "notification_id", 4, user_id=1, type="mention",
            related_type="message", related_id=81,
            preview_text="INTELPLAYZ: <@1> can you take a look when you're back?",
            is_read=0, created_at=U2)
    _upsert(db, Notification, "notification_id", 5, user_id=1, type="reply",
            related_type="message", related_id=82,
            preview_text="aryan: Thanks for the standup note <@1> 🙏",
            is_read=0, created_at=U3)
    _upsert(db, Notification, "notification_id", 6, user_id=1, type="mention",
            related_type="message", related_id=85,
            preview_text="INTELPLAYZ: <@1> merged the index migration, deploying now.",
            is_read=0, created_at=U4)
    _upsert(db, Notification, "notification_id", 7, user_id=1, type="reaction",
            related_type="message", related_id=6,
            preview_text="INTELPLAYZ reacted 👍 to your message",
            is_read=0, created_at=U1)
    # DM notifications — clicking these opens the DM (route /channels/@me/{chan}/{msg}),
    # scrolls to the message, and the NEW divider sits above the first unread.
    _upsert(db, Notification, "notification_id", 8, user_id=1, type="reply",
            related_type="message", related_id=91,
            preview_text="Hydra: ping me when you're online 🙂",
            is_read=0, created_at=DM_U2)
    _upsert(db, Notification, "notification_id", 9, user_id=1, type="mention",
            related_type="message", related_id=92,
            preview_text="aryan: <@1> you in for friday?",
            is_read=0, created_at=DM_U3)

    # ── user_join system messages (one per server_member) ────────────────
    # Discord shows a "X is here." / "Welcome, X." / "X just slid into the
    # server." row per member, with a Wave-to-say-hi sticker button. We seed
    # one of these for every existing server_member so the channel history
    # looks lived-in, then the API emits more whenever new members join.
    #
    # Message ids are picked so that `message_id ASC` (the channel feed's
    # display order) matches each channel's chronological story: chat first,
    # then joins, then the demo poll + its close. `created_at` is set just
    # after each channel's last existing chat so day-separator rendering and
    # grouping stays sane (the original ServerMember.joined_at stays as the
    # source of truth for "when did X actually join the guild" — see
    # `/api/guilds/{id}/members`).
    # ASRA AI Labs (server_id=1) → posted in #general (channel_id=2)
    JOIN_T_ASRA = datetime(2026, 5, 26, 11, 15, 0)  # after msg 6 @ M6=11:00
    _upsert(db, Message, "message_id", 50, channel_id=2, user_id=1,
            content=None, message_type="user_join", created_at=JOIN_T_ASRA)
    _upsert(db, Message, "message_id", 51, channel_id=2, user_id=3,
            content=None, message_type="user_join",
            created_at=datetime(2026, 5, 26, 11, 16, 0))
    _upsert(db, Message, "message_id", 52, channel_id=2, user_id=4,
            content=None, message_type="user_join",
            created_at=datetime(2026, 5, 26, 11, 17, 0))
    # Gaming Hangout (server_id=2) → posted in #general (channel_id=9)
    JOIN_T_GAMING = datetime(2026, 5, 25, 21, 0, 0)  # after msg 11 @ May 25 20:00
    _upsert(db, Message, "message_id", 70, channel_id=9, user_id=2,
            content=None, message_type="user_join", created_at=JOIN_T_GAMING)
    _upsert(db, Message, "message_id", 71, channel_id=9, user_id=1,
            content=None, message_type="user_join",
            created_at=datetime(2026, 5, 25, 21, 1, 0))
    _upsert(db, Message, "message_id", 72, channel_id=9, user_id=3,
            content=None, message_type="user_join",
            created_at=datetime(2026, 5, 25, 21, 2, 0))
    _upsert(db, Message, "message_id", 73, channel_id=9, user_id=4,
            content=None, message_type="user_join",
            created_at=datetime(2026, 5, 25, 21, 3, 0))

    # ── A demo closed poll in ASRA #general (channel_id=2) ───────────────
    # The poll already expired and is is_finalized=1, with the poll_result
    # system message seeded explicitly. We could leave is_finalized=0 and let
    # the lazy finalizer in `list_messages` emit the poll_result on first
    # fetch, but explicit seeding keeps `pnpm seed` idempotent.
    POLL_CREATED = datetime(2026, 5, 26, 11, 30, 0)
    POLL_EXPIRED = datetime(2026, 5, 26, 11, 55, 0)
    _upsert(db, Message, "message_id", 60, channel_id=2, user_id=3,
            content=None, message_type="default", created_at=POLL_CREATED)
    _upsert(db, Poll, "poll_id", 1, message_id=60,
            question_text="lunch?", allow_multiselect=0, layout_type=1,
            expires_at=POLL_EXPIRED, is_finalized=1)
    _upsert(db, PollAnswer, "answer_id", 1, poll_id=1, ordinal=1, text="pizza", emoji=None)
    _upsert(db, PollAnswer, "answer_id", 2, poll_id=1, ordinal=2, text="sushi", emoji=None)
    # Two votes for pizza (Navi + INTELPLAYZ), one for sushi (Hydra). Pizza wins.
    _upsert(db, PollVote, "poll_id", (1, 1, 1),
            poll_id=1, answer_id=1, user_id=1, voted_at=POLL_CREATED)
    _upsert(db, PollVote, "poll_id", (1, 1, 4),
            poll_id=1, answer_id=1, user_id=4, voted_at=POLL_CREATED)
    _upsert(db, PollVote, "poll_id", (1, 2, 2),
            poll_id=1, answer_id=2, user_id=2, voted_at=POLL_CREATED)
    # The poll_result system message authored by the poll's creator (aryan).
    _upsert(db, Message, "message_id", 61, channel_id=2, user_id=3,
            content=None, message_type="poll_result",
            reply_to_message_id=60, created_at=POLL_EXPIRED)

    # ── Forum #help-forum (channel 8): tags + 4 demo posts ─────────────────
    # Tags live on the forum channel itself; post threads carry zero-or-more.
    _upsert(db, ForumTag, "tag_id", 1, channel_id=8, name="Question",
            emoji="❓", moderated=0, position=0)
    _upsert(db, ForumTag, "tag_id", 2, channel_id=8, name="Bug",
            emoji="🐛", moderated=0, position=1)
    _upsert(db, ForumTag, "tag_id", 3, channel_id=8, name="Discussion",
            emoji="💬", moderated=0, position=2)
    _upsert(db, ForumTag, "tag_id", 4, channel_id=8, name="Resolved",
            emoji="✅", moderated=1, position=3)

    # Anchor times for forum posts (most recent first).
    FP1 = datetime(2026, 5, 28, 16, 30, 0)
    FP2 = datetime(2026, 5, 29, 9, 15, 0)
    FP3 = datetime(2026, 5, 29, 14, 0, 0)
    FP4 = datetime(2026, 5, 30, 8, 45, 0)

    # Post 1 — channel 20, OP msg 100, applied [Question]
    _upsert(db, Channel, "channel_id", 20, server_id=1, parent_channel_id=8,
            name="How do you handle webhook retries?", type="public_thread",
            position=0, created_at=FP1)
    _upsert(db, Message, "message_id", 100, channel_id=20, user_id=3,
            content="We've been getting duplicate POSTs when Discord retries. "
                    "Is the right move idempotency keys, or does anyone do something simpler?",
            message_type="default", created_at=FP1)
    # Two unique participants (OP user 3 + replier user 1) → member_count 2.
    _upsert(db, ThreadMetadata, "channel_id", 20, channel_id=20, owner_id=3,
            starter_message_id=100, member_count=2)
    _upsert(db, ThreadMember, "channel_id", (20, 3), channel_id=20, user_id=3,
            joined_at=FP1)
    _upsert(db, ForumPostTag, "channel_id", (20, 1), channel_id=20, tag_id=1)
    _upsert(db, Message, "message_id", 101, channel_id=20, user_id=1,
            content="Idempotency keys are the right call.",
            message_type="default",
            created_at=datetime(2026, 5, 28, 17, 0, 0))
    _upsert(db, ThreadMember, "channel_id", (20, 1), channel_id=20, user_id=1,
            joined_at=datetime(2026, 5, 28, 17, 0, 0))

    # Post 2 — channel 21, OP msg 102, applied [Bug, Resolved]
    _upsert(db, Channel, "channel_id", 21, server_id=1, parent_channel_id=8,
            name="Voice channel jitter on macOS", type="public_thread",
            position=0, created_at=FP2)
    _upsert(db, Message, "message_id", 102, channel_id=21, user_id=4,
            content="Anyone else seeing 200ms+ jitter in voice channels on the latest "
                    "macOS build? Reverting to last week's build fixes it for me.",
            message_type="default", created_at=FP2)
    _upsert(db, ThreadMetadata, "channel_id", 21, channel_id=21, owner_id=4,
            starter_message_id=102, member_count=1)
    _upsert(db, ThreadMember, "channel_id", (21, 4), channel_id=21, user_id=4,
            joined_at=FP2)
    _upsert(db, ForumPostTag, "channel_id", (21, 2), channel_id=21, tag_id=2)
    _upsert(db, ForumPostTag, "channel_id", (21, 4), channel_id=21, tag_id=4)

    # Post 3 — channel 22, OP msg 103, applied [Discussion]
    _upsert(db, Channel, "channel_id", 22, server_id=1, parent_channel_id=8,
            name="What's your favorite editor in 2026?", type="public_thread",
            position=0, created_at=FP3)
    _upsert(db, Message, "message_id", 103, channel_id=22, user_id=2,
            content="Curious what everyone's using. I've been on Zed for six months and "
                    "haven't looked back.",
            message_type="default", created_at=FP3)
    # Three unique participants (OP user 2 + repliers 1 and 3) → member_count 3.
    _upsert(db, ThreadMetadata, "channel_id", 22, channel_id=22, owner_id=2,
            starter_message_id=103, member_count=3)
    _upsert(db, ThreadMember, "channel_id", (22, 2), channel_id=22, user_id=2,
            joined_at=FP3)
    _upsert(db, ForumPostTag, "channel_id", (22, 3), channel_id=22, tag_id=3)
    _upsert(db, Message, "message_id", 104, channel_id=22, user_id=1,
            content="Still on VS Code, but I keep meaning to try Zed.",
            message_type="default",
            created_at=datetime(2026, 5, 29, 14, 30, 0))
    _upsert(db, ThreadMember, "channel_id", (22, 1), channel_id=22, user_id=1,
            joined_at=datetime(2026, 5, 29, 14, 30, 0))
    _upsert(db, Message, "message_id", 105, channel_id=22, user_id=3,
            content="Neovim gang represent 🎩",
            message_type="default",
            created_at=datetime(2026, 5, 29, 15, 0, 0))
    _upsert(db, ThreadMember, "channel_id", (22, 3), channel_id=22, user_id=3,
            joined_at=datetime(2026, 5, 29, 15, 0, 0))

    # Post 4 — channel 23, OP msg 106, applied [Question]
    _upsert(db, Channel, "channel_id", 23, server_id=1, parent_channel_id=8,
            name="Recommended way to test slash commands?", type="public_thread",
            position=0, created_at=FP4)
    _upsert(db, Message, "message_id", 106, channel_id=23, user_id=1,
            content="Setting up CI for a slash-command bot. What's the right mock "
                    "boundary — at the gateway, at the HTTP layer, or above?",
            message_type="default", created_at=FP4)
    _upsert(db, ThreadMetadata, "channel_id", 23, channel_id=23, owner_id=1,
            starter_message_id=106, member_count=1)
    _upsert(db, ThreadMember, "channel_id", (23, 1), channel_id=23, user_id=1,
            joined_at=FP4)
    _upsert(db, ForumPostTag, "channel_id", (23, 1), channel_id=23, tag_id=1)

    # ── #help-forum (channel 8) unread state → sidebar shows "2 New" ───────
    # Navi has already read the two older posts (20: webhook retries, 21: voice
    # jitter) up to their latest message, but the two newer posts (22: editors,
    # 23: slash-command testing) are still unread. The sidebar derives a forum's
    # blue "N New" label from the count of its child posts that are unread, so
    # this seeds a deterministic "2 New" (without these rows all 4 would be
    # unread only by omission — an accidental, not intentional, state).
    _upsert(db, ChannelRead, "user_id", (1, 20), user_id=1, channel_id=20,
            last_read_message_id=101, mention_count=0,
            updated_at=datetime(2026, 5, 28, 17, 30, 0))
    _upsert(db, ChannelRead, "user_id", (1, 21), user_id=1, channel_id=21,
            last_read_message_id=102, mention_count=0, updated_at=FP2)

    # ── Audit log breadcrumbs (Navi created the ASRA channels + roles) ─────
    _upsert(db, AuditLog, "log_id", 1, server_id=1, actor_id=1,
            target_type="channel", target_id=2, action_type="create",
            reason="Initial channel layout.", created_at=D1)
    _upsert(db, AuditLog, "log_id", 2, server_id=1, actor_id=1,
            target_type="role", target_id=2, action_type="create",
            reason="Admin role for owner.", created_at=D1)
    _upsert(db, AuditLog, "log_id", 3, server_id=2, actor_id=2,
            target_type="member", target_id=5, action_type="ban",
            reason="Hate speech in #game-chat.",
            created_at=datetime(2026, 5, 24, 12, 0, 0))

    # ── Settings-feature demo content in #random (channel 4) ───────────────
    # Isolated here so it exercises the Appearance → Messages toggles
    # (spoiler reveal, emoji reactions, "media as links" vs "uploaded media")
    # without disturbing the tuned unread/Inbox state of #general / #engineering.
    DM0 = datetime(2026, 5, 26, 11, 10, 0)
    DM1 = datetime(2026, 5, 26, 11, 12, 0)
    DM2 = datetime(2026, 5, 26, 11, 14, 0)
    DM3 = datetime(2026, 5, 26, 11, 16, 0)
    DM4 = datetime(2026, 5, 26, 11, 18, 0)

    # Text spoiler — reveal behaviour follows the "Show spoiler content" setting.
    _upsert(db, Message, "message_id", 200, channel_id=4, user_id=3,
            content="Finished the series last night — the twist is ||the AI was the villain all along|| 😮",
            created_at=DM0)
    _upsert(db, Reaction, "reaction_id", 13, message_id=200, user_id=1, unicode_emoji="😮", created_at=DM0)
    _upsert(db, Reaction, "reaction_id", 11, message_id=200, user_id=4, unicode_emoji="🔥", created_at=DM0)

    # Link-style media (GIF posted to chat) — gated by "When posted as links to chat".
    _upsert(db, Message, "message_id", 201, channel_id=4, user_id=1,
            content="when the build finally passes", created_at=DM1)
    _upsert(db, MessageAttachment, "attachment_id", 1, message_id=201,
            file_url="/gifs/excited.webm", file_name="excited.webm", mime_type="video/webm",
            width=480, height=270, is_spoiler=0, description="excited reaction gif")

    # Uploaded image — gated by "When uploaded directly to Discord".
    _upsert(db, Message, "message_id", 202, channel_id=4, user_id=4,
            content="here's the screenshot from today's session", created_at=DM2)
    _upsert(db, MessageAttachment, "attachment_id", 2, message_id=202,
            file_url=_seed_upload_image("frontend/public/images/clyde.png", "seed-demo-shot.png"),
            file_name="screenshot.png", mime_type="image/png",
            file_size=35136, width=512, height=512, is_spoiler=0, description="session screenshot")
    _upsert(db, Reaction, "reaction_id", 12, message_id=202, user_id=1, unicode_emoji="👀", created_at=DM2)

    # Spoiler-flagged uploaded image — blurred until reveal (or auto-revealed when
    # "Show spoiler content" is set to Always).
    _upsert(db, Message, "message_id", 203, channel_id=4, user_id=3,
            content="big spoiler from the finale, don't peek 👀", created_at=DM3)
    _upsert(db, MessageAttachment, "attachment_id", 3, message_id=203,
            file_url=_seed_upload_image("frontend/public/stickers/818596923887583302.png", "seed-demo-spoiler.png"),
            file_name="finale.png", mime_type="image/png",
            file_size=628923, width=320, height=320, is_spoiler=1, description="finale spoiler")

    # Mark #random fully read so the demo adds no unread badge / Inbox noise.
    _upsert(db, ChannelRead, "user_id", (1, 4), user_id=1, channel_id=4,
            last_read_message_id=203, mention_count=0, updated_at=DM4)

    db.flush()
    print("    ✓ 6 users, 2 servers (ASRA + Gaming Hangout), 14 channels, 19 messages, "
          "3 friend rows, 1 block, 3 notifications, 4 inbox sources.")
