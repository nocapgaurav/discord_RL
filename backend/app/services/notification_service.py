"""Notification-inbox enrichment + read-state service.

The ``notifications`` table stores lightweight inbox rows (``type``,
``related_type``/``related_id``, ``preview_text``, ``is_read``). The inbox UI
needs more than that to render a Discord-faithful row: the related entity's
display name + avatar/icon, and a navigable route so clicking the row can jump
to the message / DM / server.

This service resolves a *batch* of notifications into enriched view objects in a
fixed number of queries (no per-row N+1), regardless of how many notifications
or how many distinct related entities they reference. The viewer is always
``settings.current_user_id`` (single-user, no-auth instance).
"""

from __future__ import annotations

from typing import Dict, List, Optional, Sequence

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.channels import Channel
from app.models.messages import Message
from app.models.notifications import Notification
from app.models.servers import Server
from app.models.users import User


class NotificationTarget:
    """Resolved navigation + display context for one notification.

    ``route`` is a frontend path (``/channels/{server}/{channel}/{message}`` for a
    message, ``/channels/@me/{channel}`` for a DM, ``/channels/{server}`` for a
    server, ``/channels/@me`` for a friend request). ``None`` when the related
    entity is gone (deleted message, left server) — the row still renders but is
    non-navigable.
    """

    __slots__ = ("route", "actor_name", "actor_avatar_url", "icon_url")

    def __init__(
        self,
        route: Optional[str],
        actor_name: Optional[str] = None,
        actor_avatar_url: Optional[str] = None,
        icon_url: Optional[str] = None,
    ) -> None:
        self.route = route
        self.actor_name = actor_name
        self.actor_avatar_url = actor_avatar_url
        self.icon_url = icon_url


def list_for_user(db: Session, user_id: int, limit: int) -> List[Notification]:
    """The user's most recent notifications, newest first."""
    return list(
        db.execute(
            select(Notification)
            .where(Notification.user_id == user_id)
            .order_by(Notification.created_at.desc())
            .limit(limit)
        )
        .scalars()
        .all()
    )


def unread_count(db: Session, user_id: int) -> int:
    """Count of the user's unread notifications (drives the bell badge)."""
    return int(
        db.execute(
            select(func.count())
            .select_from(Notification)
            .where(Notification.user_id == user_id, Notification.is_read == 0)
        ).scalar_one()
    )


def mark_all_read(db: Session, user_id: int) -> int:
    """Mark every unread notification read for the user. Returns rows updated.

    Caller commits. One UPDATE — no per-row round trip.
    """
    from sqlalchemy import update

    result = db.execute(
        update(Notification)
        .where(Notification.user_id == user_id, Notification.is_read == 0)
        .values(is_read=1)
    )
    return int(result.rowcount or 0)


def resolve_targets(
    db: Session, notifications: Sequence[Notification]
) -> Dict[int, NotificationTarget]:
    """Batch-resolve every notification's navigation + display context.

    Groups the notifications by ``related_type`` and runs one query per type
    (message / user / server), then maps each notification id to its
    ``NotificationTarget``. Total queries are bounded by the number of distinct
    related types (≤3), not the row count.
    """
    by_type: Dict[str, List[Notification]] = {}
    for n in notifications:
        if n.related_type and n.related_id is not None:
            by_type.setdefault(n.related_type, []).append(n)

    out: Dict[int, NotificationTarget] = {}

    # ── message → /channels/{server}/{channel}/{message} (+ author context) ──
    msg_notifs = by_type.get("message", [])
    if msg_notifs:
        msg_ids = {n.related_id for n in msg_notifs if n.related_id is not None}
        rows = db.execute(
            select(
                Message.message_id,
                Message.channel_id,
                Message.user_id,
                Message.deleted_at,
                Channel.server_id,
                User.username,
                User.display_name,
                User.avatar_url,
            )
            .join(Channel, Channel.channel_id == Message.channel_id)
            .outerjoin(User, User.user_id == Message.user_id)
            .where(Message.message_id.in_(msg_ids))
        ).all()
        msg_map = {r.message_id: r for r in rows}
        for n in msg_notifs:
            mrow = msg_map.get(n.related_id) if n.related_id is not None else None
            if mrow is None or mrow.deleted_at is not None:
                out[n.notification_id] = NotificationTarget(route=None)
                continue
            route = (
                f"/channels/{mrow.server_id}/{mrow.channel_id}/{mrow.message_id}"
                if mrow.server_id is not None
                else f"/channels/@me/{mrow.channel_id}/{mrow.message_id}"
            )
            out[n.notification_id] = NotificationTarget(
                route=route,
                actor_name=mrow.display_name or mrow.username,
                actor_avatar_url=mrow.avatar_url,
            )

    # ── user → friend request / 1:1 context → /channels/@me ──────────────────
    user_notifs = by_type.get("user", [])
    if user_notifs:
        user_ids = {n.related_id for n in user_notifs if n.related_id is not None}
        urows = db.execute(
            select(User.user_id, User.username, User.display_name, User.avatar_url).where(
                User.user_id.in_(user_ids)
            )
        ).all()
        umap = {r.user_id: r for r in urows}
        for n in user_notifs:
            urow = umap.get(n.related_id) if n.related_id is not None else None
            if urow is None:
                out[n.notification_id] = NotificationTarget(route=None)
                continue
            out[n.notification_id] = NotificationTarget(
                route="/channels/@me",
                actor_name=urow.display_name or urow.username,
                actor_avatar_url=urow.avatar_url,
            )

    # ── server → /channels/{server} (+ server icon) ──────────────────────────
    server_notifs = by_type.get("server", [])
    if server_notifs:
        server_ids = {n.related_id for n in server_notifs if n.related_id is not None}
        srows = db.execute(
            select(Server.server_id, Server.name, Server.icon_url).where(
                Server.server_id.in_(server_ids)
            )
        ).all()
        smap = {r.server_id: r for r in srows}
        for n in server_notifs:
            srow = smap.get(n.related_id) if n.related_id is not None else None
            if srow is None:
                out[n.notification_id] = NotificationTarget(route=None)
                continue
            out[n.notification_id] = NotificationTarget(
                route=f"/channels/{srow.server_id}",
                actor_name=srow.name,
                icon_url=srow.icon_url,
            )

    return out
