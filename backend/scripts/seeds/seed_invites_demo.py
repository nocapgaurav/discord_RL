"""Incoming-server-invites demo seed.

Populates Navi's (``user_id = 1``) open friend-DMs with messages *other users
have sent to Navi* whose body contains a server-invite link. Each such message
renders an invite-embed card (server icon, name, "N Online · N Members",
Join / Go to Server) below the text — see ``frontend/components/InviteEmbed``
and ``frontend/lib/invite.ts``.

The invite codes reference the two real seeded servers (so the embed resolves):

- ``ASRALAB1`` → "ASRA AI Labs"  (server 1)  — Navi is already a member → "Go to Server"
- ``GAMINGHQ`` → "Gaming Hangout" (server 2)  — Navi is NOT a member → "Join"

Both link shapes the parser accepts are exercised: the app's own
``/invite/<code>`` form and the canonical ``discord.gg/<code>`` form.

Messages are inserted into the friend-DM channels created by
``seed_friends_demo`` (channel ids 100–105). All ids and timestamps are
hardcoded so re-running ``pnpm seed`` produces an identical database state.
Message ids start at 200 to avoid colliding with the demo's autoincremented
messages (max seeded id is well below 200).
"""

from __future__ import annotations

from datetime import datetime

from sqlalchemy.orm import Session

from app.models.messages import Message

from scripts.seeds.seed_discord_demo import _upsert

# ── Anchor datetimes (UTC, hardcoded for determinism) ──────────────────────
T_INVITE_OLDER = datetime(2026, 5, 28, 16, 5, 0)
T_INVITE_RECENT = datetime(2026, 5, 30, 11, 20, 0)
T_INVITE_NEW = datetime(2026, 5, 31, 19, 45, 0)


def seed_invites_demo(db: Session) -> None:
    print("  → Seeding incoming server-invite DMs (invite-embed cards)…")

    # (message_id, dm_channel_id, sender_user_id, content, created_at)
    #
    # channel 100 = DM with Alex (10), 101 = Blake (11),
    # 102 = Cora (12), 105 = Jay (15) — all accepted friends with open DMs.
    # The first three are sent BY other users TO Navi → "Join" button; the Jay
    # one (203) is sent BY Navi → "Go to Server" button. InviteEmbed's button is
    # driven by who sent the message (`sentByMe`), not by membership. The codes
    # point at real seeded servers so each embed resolves.
    _invite_dms = [
        # Alex → Navi: Gaming Hangout, discord.gg form.
        (
            200, 100, 10,
            "yo come hang in this server with the squad discord.gg/GAMINGHQ",
            T_INVITE_OLDER,
        ),
        # Blake → Navi: ASRA AI Labs, app /invite/ form with full scheme.
        (
            201, 101, 11,
            "here's the lab server in case you lost the link https://localhost:3000/invite/ASRALAB1",
            T_INVITE_RECENT,
        ),
        # Cora → Navi: Gaming Hangout, bare /invite/ form.
        (
            202, 102, 12,
            "join us for the tournament tonight /invite/GAMINGHQ",
            T_INVITE_RECENT,
        ),
        # Navi → Jay: ASRA AI Labs, discord.gg form (newest). Sent BY the current
        # user, so this embed shows "Go to Server" (sentByMe). Its message_id
        # (216) is above the Jay DM thread's ids (213–215) so it sorts to the
        # very bottom — the message list orders by message_id desc, so id (not
        # just created_at) must be the newest for it to render last.
        (
            216, 105, 1,
            "come check out the AI labs server — discord.gg/ASRALAB1",
            T_INVITE_NEW,
        ),
    ]

    # Messages are inserted one-at-a-time so the dbchangelog AFTER INSERT
    # trigger gets a distinct strftime tick per row (a batch insert would
    # collide on identical microsecond stamps).
    for msg_id, channel_id, sender_id, content, anchor in _invite_dms:
        _upsert(
            db, Message, "message_id", msg_id,
            message_id=msg_id,
            channel_id=channel_id,
            user_id=sender_id,
            content=content,
            message_type="default",
            created_at=anchor,
        )
        db.flush()

    print("    ✓ 4 invite-embed DMs (2× ASRA AI Labs, 2× Gaming Hangout) — 3 "
          "incoming → 'Join', 1 outgoing (Navi→Jay) → 'Go to Server'; both "
          "/invite/ and discord.gg shapes.")
