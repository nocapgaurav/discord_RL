"""Helpers that emit system-type messages (user_join, poll_result).

A "system message" is a regular row in ``messages`` whose ``message_type`` is one
of the system kinds (``user_join``, ``poll_result``, ``thread_starter``, …). It
has no ``content`` of its own — the frontend renders the copy itself based on
``message_type`` and ancillary data attached at serialization time.

Two emit points today:

- :func:`emit_user_join` — called from the seed backfill and (in the future)
  from the invite-accept / member-add flow when a new user joins a server.
- :func:`finalize_expired_polls` — called lazily from
  ``GET /channels/{id}/messages``. Any poll in the channel whose ``expires_at``
  has passed and which is not yet ``is_finalized`` gets flipped, and a
  ``poll_result`` system message is inserted just after the poll's original
  message (in created_at order, matching what Discord does on web).

Single-user / no-realtime instance: we do not need a background scheduler —
lazy on-read is sufficient because the only consumer is the message-list
endpoint that the same user is about to read.
"""

from __future__ import annotations

import hashlib
from datetime import datetime
from typing import List, Tuple

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.messages import Message
from app.models.polls import Poll

# ── User join: rotating copy variants ──────────────────────────────────────
#
# Discord rotates between many "welcome" lines. We pick deterministically per
# (user_id, server_id, joined_at) so the same row always shows the same copy
# across re-renders. The frontend re-renders the line itself, but we also pass
# back the variant index so any future reword (a11y tooltip, screenshot test)
# can resolve to the same string.
#
# Each entry is rendered on the frontend as:  ``f"{author} {suffix}"``
# i.e. the author's display name comes first, then the line below. Keep the
# suffix punctuation-complete (Discord uses a period at the end of each).
JOIN_LINE_SUFFIXES: Tuple[str, ...] = (
    "is here.",
    "just landed.",
    "just slid into the server.",
    "just showed up. Hold my beer.",
    "just joined. Everyone, look busy!",
    "just joined the party.",
    "joined the server - glhf!",
    "hopped into the server.",
    "is here to kick butt and chew bubble gum. And is all out of gum.",
    "just joined. Can I get a heal?",
)

# "Glad you're here, X." has the author *inside* the line, so we treat it as a
# distinct template selected on the same hash.
JOIN_LINE_TEMPLATES: Tuple[str, ...] = (
    "Glad you're here, {name}.",
    "Welcome, {name}. We hope you brought pizza.",
    "A wild {name} appeared.",
    "{name} just slid into the server.",
)


def _stable_hash(*parts: object) -> int:
    """Deterministic non-negative 32-bit hash. SHA-256 keeps it stable across runs
    (unlike Python's built-in ``hash`` which is salted per-process)."""
    joined = "|".join(str(p) for p in parts).encode()
    return int.from_bytes(hashlib.sha256(joined).digest()[:4], "big")


def pick_join_copy(user_id: int, server_id: int, joined_at: datetime) -> dict:
    """Return ``{"kind": "suffix"|"template", "index": N, "text": str}``.

    ``text`` is a template either ending in the suffix (``"{name} <suffix>"``)
    or with ``{name}`` embedded. The frontend formats it with the author's
    display name. We pre-format here so the client doesn't have to know the
    list — only the resolved string travels over the wire.
    """
    h = _stable_hash(user_id, server_id, int(joined_at.timestamp()))
    pool_size = len(JOIN_LINE_SUFFIXES) + len(JOIN_LINE_TEMPLATES)
    idx = h % pool_size
    if idx < len(JOIN_LINE_SUFFIXES):
        suffix = JOIN_LINE_SUFFIXES[idx]
        return {"kind": "suffix", "index": idx, "text": "{name} " + suffix}
    tmpl_idx = idx - len(JOIN_LINE_SUFFIXES)
    return {"kind": "template", "index": tmpl_idx, "text": JOIN_LINE_TEMPLATES[tmpl_idx]}


# ── Wave-to-say-hi sticker pool ────────────────────────────────────────────
#
# Each join row gets a deterministic sticker preview shown on its
# "Wave to say hi!" button — and clicking the button sends that exact sticker.
# This matches Discord's behavior where the previewed sticker IS what gets
# posted on click.
#
# Curated from the baked sticker catalog at
# ``frontend/public/stickers/sticker-packs.json``. Picks span multiple packs so
# the joins page doesn't look monotonous.
WAVE_STICKERS: Tuple[dict, ...] = (
    {"id": "749051341325729913", "name": "Hi", "format": "lottie",
     "asset": "/stickers/749051341325729913.json"},
    {"id": "749053210760577245", "name": "Wave", "format": "lottie",
     "asset": "/stickers/749053210760577245.json"},
    {"id": "749054120345993216", "name": "Hello", "format": "lottie",
     "asset": "/stickers/749054120345993216.json"},
    {"id": "749045492352155769", "name": "Yo", "format": "lottie",
     "asset": "/stickers/749045492352155769.json"},
    {"id": "749046077629399122", "name": "Sup", "format": "lottie",
     "asset": "/stickers/749046077629399122.json"},
    {"id": "749047112028651530", "name": "Howdy", "format": "lottie",
     "asset": "/stickers/749047112028651530.json"},
)


def pick_wave_sticker(user_id: int, server_id: int) -> dict:
    """Pick a deterministic Wave-to-say-hi sticker for a join row."""
    h = _stable_hash("wave", user_id, server_id)
    return WAVE_STICKERS[h % len(WAVE_STICKERS)]


# ── Emit helpers ───────────────────────────────────────────────────────────


def emit_user_join(
    db: Session,
    *,
    channel_id: int,
    user_id: int,
    joined_at: datetime,
) -> Message:
    """Insert a ``user_join`` system message into ``channel_id``.

    The message's ``user_id`` is set to the *joining* user — the frontend
    renders the row as "X <line> · Wave to say hi!" using that author.
    ``created_at`` is set to ``joined_at`` so the row sorts into the channel
    feed at the moment the member actually joined (rather than at seed time).
    """
    msg = Message(
        channel_id=channel_id,
        user_id=user_id,
        content=None,
        message_type="user_join",
        created_at=joined_at,
    )
    db.add(msg)
    db.flush()
    return msg


def finalize_expired_polls(db: Session, channel_id: int) -> List[Message]:
    """Mark any expired+unfinalized polls in this channel as finalized and emit
    a ``poll_result`` system message for each. Returns the list of inserted
    system messages (commit responsibility stays with the caller).

    Idempotent: a poll whose ``poll_result`` row already exists (i.e. someone
    already finalized it earlier) is skipped on the inserts side because
    ``is_finalized`` is already 1 — we only flip rows still at 0.
    """
    now = datetime.utcnow()
    # All polls whose original message lives in this channel, not yet finalized,
    # past expires_at. One join keeps it a single query.
    rows = list(
        db.execute(
            select(Poll, Message)
            .join(Message, Message.message_id == Poll.message_id)
            .where(
                Message.channel_id == channel_id,
                Poll.is_finalized == 0,
                Poll.expires_at <= now,
            )
        ).all()
    )
    if not rows:
        return []
    emitted: List[Message] = []
    for poll, original in rows:
        poll.is_finalized = 1
        # The poll_result message is authored by the poll's creator (same as
        # the original poll message author) so it groups visually with the
        # poll. Discord shows the line as "X's poll <Q> has closed."
        result_msg = Message(
            channel_id=channel_id,
            user_id=original.user_id,
            content=None,
            message_type="poll_result",
            reply_to_message_id=original.message_id,
            created_at=poll.expires_at,
        )
        db.add(result_msg)
        emitted.append(result_msg)
    db.flush()
    return emitted
