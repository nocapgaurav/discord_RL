"""Friends-page demo seed.

Populates the Friends view (route ``/channels/@me``) for the current user
(``user_id = 1``) with a realistic mix of:

- Accepted friends across every presence status: ``online``, ``idle``, ``dnd``,
  ``invisible``, ``offline`` (one of each, plus extras so the list isn't empty).
- Incoming pending friend requests (``status='pending'`` with
  ``action_user_id != 1``) — these are what the Friends > Pending tab surfaces
  under the "Incoming" group.
- One outgoing pending request (``action_user_id = 1``) so the "Outgoing" group
  isn't empty either.
- A favorited friend so the Favorites filter has content.

All ids, timestamps, usernames, and bios are hardcoded so re-running
``pnpm seed`` produces an identical database state. New users start at
``user_id = 10`` to avoid colliding with the existing demo seed (users 1–6).
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy.orm import Session

from app.models import Friend, User
from app.models.channels import Channel, ChannelMember
from app.models.messages import Message
from app.models.reads import ChannelRead

from scripts.seeds.seed_discord_demo import _upsert

# ── Anchor datetimes (UTC, hardcoded for determinism) ──────────────────────
T_FRIENDSHIP_OLD = datetime(2026, 5, 1, 10, 0, 0)
T_FRIENDSHIP_RECENT = datetime(2026, 5, 20, 14, 30, 0)
T_REQUEST_NEW = datetime(2026, 5, 27, 9, 15, 0)
T_REQUEST_OLDER = datetime(2026, 5, 26, 17, 45, 0)
T_REQUEST_OLDEST = datetime(2026, 5, 25, 11, 0, 0)


def seed_friends_demo(db: Session) -> None:
    print("  → Seeding Friends-page demo data (presences + incoming requests)…")

    # ── Accepted-friend pool — varied presence states ──────────────────────
    _upsert(
        db, User, "user_id", 10,
        username="alex_morgan", display_name="Alex Morgan",
        email="alex.morgan@example.com", password_hash="",
        status="online",
        bio="Frontend engineer, plays Valorant.",
    )
    _upsert(
        db, User, "user_id", 11,
        username="blake_chen", display_name="Blake Chen",
        email="blake.chen@example.com", password_hash="",
        status="idle",
        bio="AFK — back in 10.",
    )
    _upsert(
        db, User, "user_id", 12,
        username="cora_diaz", display_name="Cora Diaz",
        email="cora.diaz@example.com", password_hash="",
        status="dnd",
        bio="In a focus block, ping only if urgent.",
    )
    _upsert(
        db, User, "user_id", 13,
        username="drew_kim", display_name="Drew Kim",
        email="drew.kim@example.com", password_hash="",
        status="invisible",
        bio="Mostly lurking.",
    )
    _upsert(
        db, User, "user_id", 14,
        username="eli_patel", display_name="Eli Patel",
        email="eli.patel@example.com", password_hash="",
        status="offline",
        bio="Backend engineer, infra.",
    )
    _upsert(
        db, User, "user_id", 15,
        username="jay_singh", display_name="Jay Singh",
        email="jay.singh@example.com", password_hash="",
        status="online",
        bio="Designer + side-project enjoyer.",
    )

    # ── Incoming-request pool — these users sent Navi a friend request ─────
    _upsert(
        db, User, "user_id", 20,
        username="faye_nguyen", display_name="Faye Nguyen",
        email="faye.nguyen@example.com", password_hash="",
        status="online",
        bio="Met you at the ASRA meetup.",
    )
    _upsert(
        db, User, "user_id", 21,
        username="gus_brown", display_name="Gus Brown",
        email="gus.brown@example.com", password_hash="",
        status="idle",
        bio="Pixel artist, gamejam regular.",
    )
    _upsert(
        db, User, "user_id", 22,
        username="huma_ali", display_name="Huma Ali",
        email="huma.ali@example.com", password_hash="",
        status="dnd",
        bio="Working on a thesis, deep-focus mode.",
    )
    _upsert(
        db, User, "user_id", 23,
        username="kira_oda", display_name="Kira Oda",
        email="kira.oda@example.com", password_hash="",
        status="offline",
        bio="Streamer / VTuber adjacent.",
    )

    # ── Outgoing-request pool — Navi asked, they haven't replied ───────────
    _upsert(
        db, User, "user_id", 30,
        username="iris_lee", display_name="Iris Lee",
        email="iris.lee@example.com", password_hash="",
        status="online",
        bio="Mutual server: Gaming Hangout.",
    )

    # ── Accepted friendships (pair always stored with user_id1 < user_id2) ─
    # Navi (1) ↔ Alex (10) — online
    _upsert(
        db, Friend, "user_id1", (1, 10),
        user_id1=1, user_id2=10, status="accepted", action_user_id=10,
        is_favorite_for_user1=0, is_favorite_for_user2=0,
        created_at=T_FRIENDSHIP_OLD,
        updated_at=T_FRIENDSHIP_OLD,
    )
    # Navi (1) ↔ Blake (11) — idle
    _upsert(
        db, Friend, "user_id1", (1, 11),
        user_id1=1, user_id2=11, status="accepted", action_user_id=1,
        is_favorite_for_user1=0, is_favorite_for_user2=0,
        created_at=T_FRIENDSHIP_OLD,
        updated_at=T_FRIENDSHIP_OLD,
    )
    # Navi (1) ↔ Cora (12) — dnd
    _upsert(
        db, Friend, "user_id1", (1, 12),
        user_id1=1, user_id2=12, status="accepted", action_user_id=12,
        is_favorite_for_user1=0, is_favorite_for_user2=0,
        created_at=T_FRIENDSHIP_RECENT,
        updated_at=T_FRIENDSHIP_RECENT,
    )
    # Navi (1) ↔ Drew (13) — invisible (shows as offline to Navi)
    _upsert(
        db, Friend, "user_id1", (1, 13),
        user_id1=1, user_id2=13, status="accepted", action_user_id=1,
        is_favorite_for_user1=0, is_favorite_for_user2=0,
        created_at=T_FRIENDSHIP_RECENT,
        updated_at=T_FRIENDSHIP_RECENT,
    )
    # Navi (1) ↔ Eli (14) — offline
    _upsert(
        db, Friend, "user_id1", (1, 14),
        user_id1=1, user_id2=14, status="accepted", action_user_id=14,
        is_favorite_for_user1=0, is_favorite_for_user2=0,
        created_at=T_FRIENDSHIP_OLD,
        updated_at=T_FRIENDSHIP_OLD,
    )
    # Navi (1) ↔ Jay (15) — online, favorited by Navi
    _upsert(
        db, Friend, "user_id1", (1, 15),
        user_id1=1, user_id2=15, status="accepted", action_user_id=1,
        is_favorite_for_user1=1, is_favorite_for_user2=0,
        created_at=T_FRIENDSHIP_RECENT,
        updated_at=T_FRIENDSHIP_RECENT,
    )

    # ── Incoming pending requests (action_user_id != 1) ────────────────────
    # Faye → Navi (newest)
    _upsert(
        db, Friend, "user_id1", (1, 20),
        user_id1=1, user_id2=20, status="pending", action_user_id=20,
        is_favorite_for_user1=0, is_favorite_for_user2=0,
        created_at=T_REQUEST_NEW,
        updated_at=T_REQUEST_NEW,
    )
    # Gus → Navi
    _upsert(
        db, Friend, "user_id1", (1, 21),
        user_id1=1, user_id2=21, status="pending", action_user_id=21,
        is_favorite_for_user1=0, is_favorite_for_user2=0,
        created_at=T_REQUEST_OLDER,
        updated_at=T_REQUEST_OLDER,
    )
    # Huma → Navi
    _upsert(
        db, Friend, "user_id1", (1, 22),
        user_id1=1, user_id2=22, status="pending", action_user_id=22,
        is_favorite_for_user1=0, is_favorite_for_user2=0,
        created_at=T_REQUEST_OLDER,
        updated_at=T_REQUEST_OLDER,
    )
    # Kira → Navi (oldest)
    _upsert(
        db, Friend, "user_id1", (1, 23),
        user_id1=1, user_id2=23, status="pending", action_user_id=23,
        is_favorite_for_user1=0, is_favorite_for_user2=0,
        created_at=T_REQUEST_OLDEST,
        updated_at=T_REQUEST_OLDEST,
    )

    # ── Outgoing pending request (action_user_id == 1) ─────────────────────
    # Navi → Iris
    _upsert(
        db, Friend, "user_id1", (1, 30),
        user_id1=1, user_id2=30, status="pending", action_user_id=1,
        is_favorite_for_user1=0, is_favorite_for_user2=0,
        created_at=T_REQUEST_OLDER,
        updated_at=T_REQUEST_OLDER,
    )

    # ── Cross-friendships between Navi's friends (mutual-friends data) ─────
    # These make the user-profile "N Mutual Friends" tab + popout facepile
    # non-empty: a mutual friend of Navi (1) and a target T is any user that
    # is accepted friends with BOTH. By linking some of Navi's friends to each
    # other, viewing one's profile surfaces the others as mutual friends.
    #   Alex (10) ↔ Blake (11)  → mutual-with-Navi for both: {the other, …}
    #   Alex (10) ↔ Jay (15)
    #   Cora (12) ↔ Jay (15)
    #   Blake (11) ↔ Eli (14)
    _cross_friendships = [
        (10, 11),  # Alex ↔ Blake
        (10, 15),  # Alex ↔ Jay
        (12, 15),  # Cora ↔ Jay
        (11, 14),  # Blake ↔ Eli
        # Hydra (2) — a server chat user Navi clicks often — is friends with
        # the whole accepted-friend pool + Aryan. Since all of them are also
        # Navi's friends, Hydra's profile now shows MANY mutual friends
        # (7 total), exercising the popout facepile's "+N" overflow and the
        # modal's scrollable mutual-friends list.
        (2, 3),    # Hydra ↔ Aryan  (also seeded in seed_discord_demo)
        (2, 10),   # Hydra ↔ Alex
        (2, 11),   # Hydra ↔ Blake
        (2, 12),   # Hydra ↔ Cora
        (2, 13),   # Hydra ↔ Drew
        (2, 14),   # Hydra ↔ Eli
        (2, 15),   # Hydra ↔ Jay
    ]
    for a, b in _cross_friendships:
        lo, hi = (a, b) if a < b else (b, a)
        _upsert(
            db, Friend, "user_id1", (lo, hi),
            user_id1=lo, user_id2=hi, status="accepted", action_user_id=lo,
            is_favorite_for_user1=0, is_favorite_for_user2=0,
            created_at=T_FRIENDSHIP_OLD,
            updated_at=T_FRIENDSHIP_OLD,
        )

    db.flush()

    # ── DM channels for accepted friends (one open DM per row) ─────────────
    # The DM sidebar reads from /users/@me/channels; without these the
    # sidebar is empty until the user manually opens a DM from Friends > All.
    # Channel ids are hardcoded (100+) so re-running stays deterministic and
    # doesn't fight the autoincrement counter used by the demo's other seeds.
    _dm_pairs = [
        (100, 10, T_FRIENDSHIP_OLD),       # Alex (online)
        (101, 11, T_FRIENDSHIP_OLD),       # Blake (idle)
        (102, 12, T_FRIENDSHIP_RECENT),    # Cora (dnd)
        (103, 13, T_FRIENDSHIP_RECENT),    # Drew (invisible)
        (104, 14, T_FRIENDSHIP_OLD),       # Eli (offline)
        (105, 15, T_FRIENDSHIP_RECENT),    # Jay (online + favorite)
    ]
    for ch_id, other_id, anchor in _dm_pairs:
        _upsert(
            db, Channel, "channel_id", ch_id,
            channel_id=ch_id, type="dm", name=None, position=0,
            created_at=anchor,
        )
        # Members are inserted one-at-a-time so the dbchangelog AFTER INSERT
        # trigger gets a distinct strftime tick per row (batch insert would
        # collide on identical microsecond stamps).
        _upsert(
            db, ChannelMember, "channel_id", (ch_id, 1),
            channel_id=ch_id, user_id=1,
        )
        db.flush()
        _upsert(
            db, ChannelMember, "channel_id", (ch_id, other_id),
            channel_id=ch_id, user_id=other_id,
        )
        db.flush()

    # ── DM conversation threads ────────────────────────────────────────────
    # Each DM gets a short back-and-forth between Navi (1) and the friend so the
    # channel isn't a single orphan line. message_ids start at 200 to stay clear
    # of the demo seed's <=113 range. Times step by one minute within a thread.
    # The last sender in each thread + whether a read marker exists determines
    # the unread pill: DMs 100/102/103/105 END on an INCOMING message and get NO
    # ChannelRead row → unread; DMs 101/104 end on Navi's own message → read.
    #   (channel_id, [(sender_id, text), ...], leaves_unread)
    _dm_threads: list[tuple[int, list[tuple[int, str]], bool]] = [
        (100, [  # Alex (online)
            (1,  "hey! how's the redesign going?"),
            (10, "good — just pushed the new nav"),
            (10, "did you see the new design draft?"),
        ], True),
        (101, [  # Blake (idle) — ends on Navi → read, no pill
            (11, "afk for lunch, back in 20"),
            (1,  "no worries, ping me after"),
        ], False),
        (102, [  # Cora (dnd)
            (1,  "got a sec to look at the retriever bug?"),
            (12, "in a focus block rn"),
            (12, "ping me when you're free"),
        ], True),
        (103, [  # Drew (invisible)
            (1,  "can you share the standup notes?"),
            (13, "yep one sec"),
            (13, "sent over the notes 📝"),
        ], True),
        (104, [  # Eli (offline) — ends on Navi → read, no pill
            (14, "infra migration done, all green"),
            (1,  "nice, thanks for handling it 🙏"),
        ], False),
        (105, [  # Jay (online + favorite)
            (1,  "is the release branch ready?"),
            (15, "running CI now"),
            (15, "yo the build is green, ship it 🚀"),
        ], True),
    ]
    _msg_id = 200
    for ch_id, thread, leaves_unread in _dm_threads:
        # Track each inserted message's id + sender so we can place the read
        # cursor correctly afterwards.
        thread_msgs: list[tuple[int, int]] = []  # (message_id, sender_id)
        for i, (sender_id, text) in enumerate(thread):
            _upsert(
                db, Message, "message_id", _msg_id,
                message_id=_msg_id, channel_id=ch_id, user_id=sender_id,
                content=text,
                created_at=datetime(2026, 5, 28, 16, i, 0),
            )
            db.flush()
            thread_msgs.append((_msg_id, sender_id))
            _msg_id += 1

        # Read cursor → drives the unread pill + Inbox "Unreads" tab.
        #   • read DMs (101/104): cursor at the LAST message → caught up.
        #   • unread DMs (100/102/103/105): cursor just before the trailing
        #     run of incoming messages — i.e. at the current user's (id 1) last
        #     message, or None if the friend opened the thread (everything
        #     unread). DMs surface in Unreads on any unread message, no @-mention
        #     required, so mention_count stays 0.
        if leaves_unread:
            self_ids = [mid for mid, sid in thread_msgs if sid == 1]
            last_read = self_ids[-1] if self_ids else None
        else:
            last_read = thread_msgs[-1][0]
        _upsert(
            db, ChannelRead, "user_id", (1, ch_id),
            user_id=1, channel_id=ch_id,
            last_read_message_id=last_read, mention_count=0,
            updated_at=datetime(2026, 5, 28, 16, len(thread), 0),
        )
        db.flush()

    print("    ✓ 11 friend users, 6 accepted (online/idle/dnd/invisible/offline + favorite), "
          "4 cross-friendships (mutual-friends data), "
          "4 incoming pending, 1 outgoing pending, 6 open DMs (threaded), 4 unread DMs.")
