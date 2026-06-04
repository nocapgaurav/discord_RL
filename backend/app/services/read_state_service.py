"""Read-state (unread + mention badge) service.

Centralises every read/write of the ``channel_reads`` table so the ack
endpoints, the message-send path, and the DM list all share one upsert / query
implementation rather than duplicating the SELECT + INSERT-or-UPDATE logic.

A ``channel_reads`` row is **per-(user, channel)**: it stores the id of the last
message the user has read (``last_read_message_id``) and the count of unread
@-mentions (``mention_count``). A channel is *unread* for the user when its
``channels.last_message_id`` is newer than ``last_read_message_id`` (or the user
has never read it and the channel has any message).

This is a single-user, no-auth instance — the viewer is always
``settings.current_user_id`` at the call sites, but the helpers take an explicit
``user_id`` so they stay reusable.
"""

from __future__ import annotations

from datetime import datetime
from typing import Dict, Iterable, List, Optional, Sequence

from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from app.models.channels import Channel
from app.models.messages import Message
from app.models.reads import ChannelRead


def get_read(db: Session, user_id: int, channel_id: int) -> Optional[ChannelRead]:
    """Return the user's read-state row for ``channel_id`` (``None`` if never read)."""
    return db.get(ChannelRead, (user_id, channel_id))


def list_reads(db: Session, user_id: int) -> List[ChannelRead]:
    """Every read-state row the user has, newest-touched first.

    One indexed range scan (``ix_channel_reads_user_updated``) — no N+1. The
    frontend reads this once and derives every unread dot / mention pill from it.
    """
    return list(
        db.execute(
            select(ChannelRead)
            .where(ChannelRead.user_id == user_id)
            .order_by(ChannelRead.updated_at.desc())
        )
        .scalars()
        .all()
    )


def ack(
    db: Session,
    user_id: int,
    channel_id: int,
    message_id: Optional[int],
    *,
    now: Optional[datetime] = None,
) -> ChannelRead:
    """Mark ``channel_id`` read up to ``message_id`` for ``user_id``.

    Upserts the ``channel_reads`` row, advances ``last_read_message_id`` (never
    moves it backwards — acking an older message is a no-op on the marker), and
    zeroes ``mention_count``. Caller commits.
    """
    row = get_read(db, user_id, channel_id)
    stamp = now or datetime.utcnow()
    if row is None:
        row = ChannelRead(
            user_id=user_id,
            channel_id=channel_id,
            last_read_message_id=message_id,
            mention_count=0,
            updated_at=stamp,
        )
        db.add(row)
    else:
        if message_id is not None and (
            row.last_read_message_id is None or message_id > row.last_read_message_id
        ):
            row.last_read_message_id = message_id
        row.mention_count = 0
        row.updated_at = stamp
    return row


def mark_unread(
    db: Session,
    user_id: int,
    channel_id: int,
    *,
    before_message_id: Optional[int],
    now: Optional[datetime] = None,
) -> ChannelRead:
    """Mark ``channel_id`` unread from ``before_message_id`` onward.

    Discord's "Mark As Unread" — rewinds ``last_read_message_id`` to the message
    immediately *preceding* the chosen one (so the chosen message and everything
    after it show unread again). Passing ``before_message_id=None`` resets the
    channel to fully unread. Does not touch ``mention_count`` (rewinding doesn't
    re-create mention pings). Caller commits.

    The marker is resolved to a *real* preceding message id, not the arithmetic
    ``before_message_id - 1``: ``last_read_message_id`` is a FK into ``messages``
    and ids are not contiguous (deletions, non-sequential ids), so ``- 1`` would
    point at a non-existent message and violate the constraint. ``None`` when the
    chosen message is the channel's first (nothing read).
    """
    row = get_read(db, user_id, channel_id)
    stamp = now or datetime.utcnow()
    # Newest message in this channel strictly older than the chosen one — the
    # last message that stays "read". None → the chosen message is the first.
    new_marker: Optional[int] = None
    if before_message_id:
        new_marker = db.execute(
            select(func.max(Message.message_id)).where(
                Message.channel_id == channel_id,
                Message.message_id < before_message_id,
                Message.deleted_at.is_(None),
            )
        ).scalar_one_or_none()
    if row is None:
        row = ChannelRead(
            user_id=user_id,
            channel_id=channel_id,
            last_read_message_id=new_marker,
            mention_count=0,
            updated_at=stamp,
        )
        db.add(row)
    else:
        row.last_read_message_id = new_marker
        row.updated_at = stamp
    return row


def ack_guild(
    db: Session,
    user_id: int,
    channel_ids: Sequence[int],
    last_message_by_channel: Dict[int, Optional[int]],
    *,
    now: Optional[datetime] = None,
) -> int:
    """Ack every channel in ``channel_ids`` to its latest message ("mark server read").

    ``last_message_by_channel`` maps channel_id → its current last_message_id.
    Returns the number of channels acked. Caller commits.

    Prefetches all existing read rows in a single ``IN`` query, then upserts each
    in memory — avoids the per-channel ``db.get`` round-trip (N+1) that a loop of
    ``ack()`` calls would issue on a guild with many channels.
    """
    stamp = now or datetime.utcnow()
    if not channel_ids:
        return 0
    existing: Dict[int, ChannelRead] = {
        r.channel_id: r
        for r in db.execute(
            select(ChannelRead).where(
                ChannelRead.user_id == user_id,
                ChannelRead.channel_id.in_(channel_ids),
            )
        ).scalars()
    }
    for channel_id in channel_ids:
        message_id = last_message_by_channel.get(channel_id)
        row = existing.get(channel_id)
        if row is None:
            db.add(
                ChannelRead(
                    user_id=user_id,
                    channel_id=channel_id,
                    last_read_message_id=message_id,
                    mention_count=0,
                    updated_at=stamp,
                )
            )
        else:
            if message_id is not None and (
                row.last_read_message_id is None
                or message_id > row.last_read_message_id
            ):
                row.last_read_message_id = message_id
            row.mention_count = 0
            row.updated_at = stamp
    return len(channel_ids)


def unread_map(
    db: Session,
    user_id: int,
    channel_ids: Iterable[int],
    *,
    include_own: bool = False,
) -> Dict[int, "ChannelUnread"]:
    """Batched unread + mention_count for a set of channels (no N+1).

    Joins ``channels`` (for ``last_message_id``) against the user's
    ``channel_reads`` once and returns one entry per requested channel. Channels
    with no read row and no messages are *read* (not unread). Used by the DM list
    and any consumer that needs per-channel badges in a single query.

    ``include_own`` controls whether ``unread_count`` counts the user's *own*
    messages after the marker. Server channels leave it ``False`` (you aren't
    badged for your own posts). DMs pass ``True`` so the rail icon shows a count
    even when the conversation — and an explicit "Mark Unread" within it — is all
    your own messages (Discord badges a DM on its full unread depth).
    """
    ids = [c for c in channel_ids if c]
    if not ids:
        return {}
    cr = ChannelRead
    # Correlated count of unread messages (newer than the read marker, excluding
    # deleted — and the user's own unless include_own). Uses idx_msg_channel_active.
    # One scalar subquery per row, all in the single batched statement — no N+1.
    count_filters = [
        Message.channel_id == Channel.channel_id,
        Message.deleted_at.is_(None),
        Message.message_id > func.coalesce(cr.last_read_message_id, 0),
    ]
    if not include_own:
        count_filters.append(Message.user_id != user_id)
    unread_count_sq = (
        select(func.count())
        .select_from(Message)
        .where(*count_filters)
        .correlate(Channel, cr)
        .scalar_subquery()
    )
    rows = db.execute(
        select(
            Channel.channel_id,
            Channel.last_message_id,
            cr.last_read_message_id,
            cr.mention_count,
            unread_count_sq.label("unread_count"),
        )
        .outerjoin(
            cr,
            and_(cr.channel_id == Channel.channel_id, cr.user_id == user_id),
        )
        .where(Channel.channel_id.in_(ids))
    ).all()
    out: Dict[int, ChannelUnread] = {}
    for row in rows:
        unread = is_unread(row.last_message_id, row.last_read_message_id)
        out[row.channel_id] = ChannelUnread(
            unread=unread,
            mention_count=row.mention_count or 0,
            unread_count=row.unread_count or 0,
        )
    return out


def is_unread(
    last_message_id: Optional[int], last_read_message_id: Optional[int]
) -> bool:
    """True when the channel has a message newer than the user's read marker."""
    if last_message_id is None:
        return False
    return last_read_message_id is None or last_message_id > last_read_message_id


class ChannelUnread:
    """Lightweight per-channel unread result (avoids a dict-of-dicts at call sites)."""

    __slots__ = ("unread", "mention_count", "unread_count")

    def __init__(
        self, unread: bool, mention_count: int, unread_count: int = 0
    ) -> None:
        self.unread = unread
        self.mention_count = mention_count
        # Total unread messages (newer than last_read), not just @-mentions.
        self.unread_count = unread_count
