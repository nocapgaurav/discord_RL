"""Quick Switcher search service ("Find or start a conversation" / jump bar).

Powers ``GET /api/quick-switcher`` — Discord's ⌘/Ctrl-K dialog that searches
across every navigable surface the current user can reach:

- **server channels** (text / announcement / forum / media → ``text_channel``;
  voice / stage → ``voice_channel``),
- **group DMs** the user is a member of (``group_dm``),
- **users** — friends + members of mutual servers (``user`` → opens / creates a
  1:1 DM),
- **servers / guilds** the user has joined (``guild``).

Two response shapes share one endpoint:

- **Default view** (empty query, no prefix filter) → two recency-ordered
  sections: *Previous Channels* (the client's nav history, falling back to most
  recently-read channels) and *Mentions* (channels with an unread @-mention).
- **Search / filtered view** (non-empty query, or one of the ``@ # ! *``
  prefixes) → a single ranked list.

All queries are bounded (``LIMIT``) and batched — no per-row N+1 — so this stays
well under the 300 ms target on a fully-seeded DB. This is a single-user,
no-auth instance: the viewer is always ``settings.current_user_id``.
"""

from __future__ import annotations

from typing import Iterable, List, Optional, Sequence

from pydantic import BaseModel, Field
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session, aliased

from app.models.channels import Channel, ChannelMember
from app.models.reads import ChannelRead
from app.models.servers import Server, ServerCategory, ServerMember
from app.models.social import Block, Friend
from app.models.users import User

# Channel-type groupings. `#` (text) covers every text-like channel; `!` (voice)
# covers live-audio channels. Threads / categories / DMs are excluded from the
# server-channel search (they're surfaced via other result types or not at all).
TEXT_CHANNEL_TYPES = ("text", "announcement", "forum", "media")
VOICE_CHANNEL_TYPES = ("voice", "stage")

# Per-type ordering used as a ranking tiebreak. Mirrors Discord's documented
# "users → channels → servers → DMs" priority.
_TYPE_PRIORITY = {
    "user": 0,
    "text_channel": 1,
    "voice_channel": 1,
    "guild": 2,
    "group_dm": 3,
}

# Candidate cap per result-type before Python-side ranking trims to `limit`.
_CANDIDATE_CAP = 80


class QuickSwitcherResult(BaseModel):
    """A single navigable result row, discriminated by ``type``.

    One flat model covers all five result kinds so the frontend can render every
    row with one component that switches layout on ``type``. Fields not relevant
    to a given type are ``null``.
    """

    type: str = Field(
        ...,
        description=(
            "Result discriminator: `text_channel`, `voice_channel`, `group_dm`, "
            "`user`, or `guild`."
        ),
        examples=["text_channel", "user", "guild"],
    )
    # Channel / group-DM fields
    channel_id: Optional[int] = Field(
        default=None,
        description="Channel primary key (channels, group DMs). `null` for `user`/`guild`.",
        examples=[15, None],
    )
    name: Optional[str] = Field(
        default=None,
        description=(
            "Channel name (incl. any leading emoji, e.g. `🎉-welcome`) or the "
            "group-DM label. `null` for `user`/`guild` (use their own fields)."
        ),
        examples=["🎉-welcome", None],
    )
    channel_type: Optional[str] = Field(
        default=None,
        description=(
            "Raw `channels.type` used to pick the row icon "
            "(`text`/`announcement`/`forum`/`media`/`voice`/`stage`/`group_dm`)."
        ),
        examples=["text", "announcement", "voice"],
    )
    category_name: Optional[str] = Field(
        default=None,
        description="Parent category label, rendered UPPERCASE next to the name. `null` if uncategorised.",
        examples=["Community", "MARKETS", None],
    )
    server_id: Optional[int] = Field(
        default=None,
        description="Owning server id — used both for the `guild` result and a channel's parent server.",
        examples=[3, None],
    )
    server_name: Optional[str] = Field(
        default=None,
        description="Owning server name (right-aligned, muted) for a channel; the server's own name for a `guild`.",
        examples=["Boredflix", None],
    )
    server_icon_url: Optional[str] = Field(
        default=None,
        description="Server icon URL (for the `guild` result thumbnail). `null` → acronym fallback.",
        examples=["/uploads/icons/3.png", None],
    )
    mention_count: int = Field(
        default=0,
        ge=0,
        description="Unread @-mention count for the current user — rendered as the red numeric badge.",
        examples=[0, 22],
    )
    unread: bool = Field(
        default=False,
        description=(
            "True when the channel has messages newer than the user's last-read "
            "marker. Drives bright-vs-muted row text (read channels render muted)."
        ),
        examples=[True, False],
    )
    # User fields (1:1 DM target)
    user_id: Optional[int] = Field(
        default=None,
        description="User id for a `user` result (the 1:1 DM target). `null` otherwise.",
        examples=[10, None],
    )
    username: Optional[str] = Field(
        default=None,
        description="Unique handle for a `user` result.",
        examples=["kartikayy", None],
    )
    display_name: Optional[str] = Field(
        default=None,
        description="Display name for a `user` result (falls back to username in the UI).",
        examples=["Kartik", None],
    )
    avatar_url: Optional[str] = Field(
        default=None,
        description="Avatar URL for a `user` result. `null` → default avatar.",
        examples=["/uploads/avatars/10.png", None],
    )
    status: Optional[str] = Field(
        default=None,
        description="Presence string for a `user` result (`online`/`idle`/`dnd`/`offline`).",
        examples=["online", None],
    )
    recipient_ids: Optional[List[int]] = Field(
        default=None,
        description="Member ids (excluding the current user) for a `group_dm` result.",
        examples=[[10, 11], None],
    )


class QuickSwitcherResponse(BaseModel):
    """Envelope returned by ``GET /api/quick-switcher``."""

    default_view: bool = Field(
        ...,
        description=(
            "True when no query / prefix was supplied — render the `previous_channels` "
            "and `mentions` sections. False → render the flat `results` list."
        ),
        examples=[True, False],
    )
    previous_channels: List[QuickSwitcherResult] = Field(
        default_factory=list,
        description="Recency-ordered nav history (default view only). Empty when searching.",
    )
    mentions: List[QuickSwitcherResult] = Field(
        default_factory=list,
        description="Channels with an unread @-mention (default view only). Empty when searching.",
    )
    results: List[QuickSwitcherResult] = Field(
        default_factory=list,
        description="Ranked unified results (search / filtered view). Empty in the default view.",
    )


# ── internal helpers ────────────────────────────────────────────────────────


def _escape_like(term: str) -> str:
    """Escape LIKE wildcards so a literal `%`/`_` in the query isn't a wildcard."""
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _norm(s: Optional[str]) -> str:
    """Lowercase and drop leading non-alphanumeric noise (emoji / punctuation).

    `🎉-welcome` → `welcome`, `💬-general-chat` → `general-chat`. Lets a query of
    `welcome` rank a leading-emoji channel as a clean prefix match.
    """
    if not s:
        return ""
    low = s.lower()
    i = 0
    while i < len(low) and not low[i].isalnum():
        i += 1
    return low[i:]


def my_server_ids(db: Session, me: int) -> List[int]:
    return list(
        db.execute(
            select(ServerMember.server_id).where(ServerMember.user_id == me)
        ).scalars().all()
    )


def _is_unread(last_message_id: Optional[int], last_read_message_id: Optional[int]) -> bool:
    if last_message_id is None:
        return False
    return last_read_message_id is None or last_message_id > last_read_message_id


def _search_server_channels(
    db: Session,
    me: int,
    server_ids: Sequence[int],
    types: Sequence[str],
    q: str,
) -> List[QuickSwitcherResult]:
    """Search text- or voice-type channels in the user's servers."""
    if not server_ids:
        return []
    cr = aliased(ChannelRead)
    stmt = (
        select(
            Channel.channel_id,
            Channel.name,
            Channel.type,
            Channel.last_message_id,
            Channel.server_id,
            Server.name.label("server_name"),
            ServerCategory.name.label("category_name"),
            cr.mention_count,
            cr.last_read_message_id,
        )
        .join(Server, Server.server_id == Channel.server_id)
        .outerjoin(ServerCategory, ServerCategory.category_id == Channel.category_id)
        .outerjoin(cr, and_(cr.channel_id == Channel.channel_id, cr.user_id == me))
        .where(
            Channel.server_id.in_(server_ids),
            Channel.type.in_(types),
            Channel.deleted_at.is_(None),
            Channel.parent_channel_id.is_(None),
            Channel.name.is_not(None),
        )
    )
    if q:
        stmt = stmt.where(func.lower(Channel.name).like(f"%{_escape_like(q)}%", escape="\\"))
    stmt = stmt.order_by(Channel.last_message_id.desc().nullslast()).limit(_CANDIDATE_CAP)

    out: List[QuickSwitcherResult] = []
    for row in db.execute(stmt).all():
        result_type = "voice_channel" if row.type in VOICE_CHANNEL_TYPES else "text_channel"
        out.append(
            QuickSwitcherResult(
                type=result_type,
                channel_id=row.channel_id,
                name=row.name,
                channel_type=row.type,
                category_name=row.category_name,
                server_id=row.server_id,
                server_name=row.server_name,
                mention_count=row.mention_count or 0,
                unread=_is_unread(row.last_message_id, row.last_read_message_id),
            )
        )
    return out


def _search_guilds(
    db: Session, server_ids: Sequence[int], q: str
) -> List[QuickSwitcherResult]:
    if not server_ids:
        return []
    stmt = select(Server.server_id, Server.name, Server.icon_url).where(
        Server.server_id.in_(server_ids)
    )
    if q:
        stmt = stmt.where(func.lower(Server.name).like(f"%{_escape_like(q)}%", escape="\\"))
    stmt = stmt.order_by(Server.name).limit(_CANDIDATE_CAP)
    return [
        QuickSwitcherResult(
            type="guild",
            server_id=row.server_id,
            server_name=row.name,
            server_icon_url=row.icon_url,
            name=row.name,
        )
        for row in db.execute(stmt).all()
    ]


def _blocked_user_ids(db: Session, me: int) -> set[int]:
    blocked: set[int] = set()
    for row in db.execute(
        select(Block.blocker_id, Block.blocked_id).where(
            or_(Block.blocker_id == me, Block.blocked_id == me)
        )
    ).all():
        blocked.add(row.blocked_id if row.blocker_id == me else row.blocker_id)
    return blocked


def _search_users(
    db: Session, me: int, server_ids: Sequence[int], q: str
) -> List[QuickSwitcherResult]:
    """Search the `@` pool: friends + members of mutual servers (minus blocks/self)."""
    friend_ids: set[int] = {
        (r.user_id1 if r.user_id1 != me else r.user_id2)
        for r in db.execute(
            select(Friend).where(
                ((Friend.user_id1 == me) | (Friend.user_id2 == me))
                & (Friend.status == "accepted")
            )
        ).scalars().all()
    }

    # Build the candidate predicate as a single User query rather than
    # materialising the (potentially huge) co-server member set in Python first.
    # Co-server membership stays a SQL subquery, and the name LIKE filter + the
    # deterministic ORDER BY ... LIMIT are applied IN-DB — so a matching user is
    # never dropped by an arbitrary pre-cap (correctness) and we never pull tens
    # of thousands of member rows into the process (perf).
    candidate_clauses = []
    if friend_ids:
        candidate_clauses.append(User.user_id.in_(friend_ids))
    if server_ids:
        coserver_subq = select(ServerMember.user_id).where(
            ServerMember.server_id.in_(server_ids),
            ServerMember.user_id != me,
        )
        candidate_clauses.append(User.user_id.in_(coserver_subq))
    if not candidate_clauses:
        return []

    stmt = (
        select(
            User.user_id, User.username, User.display_name, User.avatar_url, User.status
        )
        .where(
            or_(*candidate_clauses),
            User.user_id != me,
            User.deleted_at.is_(None),
        )
    )
    blocked = _blocked_user_ids(db, me)
    if blocked:
        stmt = stmt.where(User.user_id.notin_(blocked))
    if q:
        like = f"%{_escape_like(q)}%"
        stmt = stmt.where(
            or_(
                func.lower(User.username).like(like, escape="\\"),
                func.lower(User.display_name).like(like, escape="\\"),
            )
        )
    stmt = stmt.order_by(User.username).limit(_CANDIDATE_CAP)
    return [
        QuickSwitcherResult(
            type="user",
            user_id=row.user_id,
            username=row.username,
            display_name=row.display_name,
            avatar_url=row.avatar_url,
            status=row.status,
            name=row.display_name or row.username,
        )
        for row in db.execute(stmt).all()
    ]


def _my_group_dms(db: Session, me: int) -> List[QuickSwitcherResult]:
    """Resolve all of the user's open group DMs with member labels.

    Bounded by the (small) number of groups the user belongs to, so loading
    members + their names up front is cheap and avoids a name-match N+1.
    """
    channels = db.execute(
        select(Channel.channel_id, Channel.name)
        .join(ChannelMember, ChannelMember.channel_id == Channel.channel_id)
        .where(
            ChannelMember.user_id == me,
            ChannelMember.closed_at.is_(None),
            Channel.type == "group_dm",
            Channel.deleted_at.is_(None),
        )
    ).all()
    if not channels:
        return []

    channel_ids = [c.channel_id for c in channels]
    members: dict[int, List[int]] = {cid: [] for cid in channel_ids}
    for row in db.execute(
        select(ChannelMember.channel_id, ChannelMember.user_id).where(
            ChannelMember.channel_id.in_(channel_ids),
            ChannelMember.user_id != me,
        )
    ).all():
        members[row.channel_id].append(row.user_id)

    all_member_ids = {uid for ids in members.values() for uid in ids}
    name_by_id = _user_label_map(db, all_member_ids)

    out: List[QuickSwitcherResult] = []
    for c in channels:
        recips = members.get(c.channel_id, [])
        label = c.name or ", ".join(name_by_id.get(uid, "Unknown") for uid in recips) or "Group DM"
        out.append(
            QuickSwitcherResult(
                type="group_dm",
                channel_id=c.channel_id,
                name=label,
                channel_type="group_dm",
                recipient_ids=recips,
            )
        )
    return out


def _user_label_map(db: Session, user_ids: Iterable[int]) -> dict[int, str]:
    ids = list(user_ids)
    if not ids:
        return {}
    rows = db.execute(
        select(User.user_id, User.username, User.display_name).where(User.user_id.in_(ids))
    ).all()
    return {r.user_id: (r.display_name or r.username) for r in rows}


# ── default-view sections (previous channels + mentions) ─────────────────────


def _recent_read_channel_ids(db: Session, me: int, limit: int) -> List[int]:
    """Fallback nav history: most recently-read channels by `channel_reads.updated_at`."""
    return list(
        db.execute(
            select(ChannelRead.channel_id)
            .where(ChannelRead.user_id == me)
            .order_by(ChannelRead.updated_at.desc())
            .limit(limit)
        ).scalars().all()
    )


def _mention_channel_ids(db: Session, me: int, limit: int) -> List[int]:
    return list(
        db.execute(
            select(ChannelRead.channel_id)
            .where(ChannelRead.user_id == me, ChannelRead.mention_count > 0)
            .order_by(ChannelRead.updated_at.desc())
            .limit(limit)
        ).scalars().all()
    )


def _resolve_channels(
    db: Session, me: int, channel_ids: Sequence[int]
) -> List[QuickSwitcherResult]:
    """Resolve a list of channel ids to results, preserving the given order.

    Handles every navigable channel kind (server channels, group DMs, 1:1 DMs).
    1:1 DMs resolve to the recipient as a `user` result. Inaccessible / deleted
    ids are silently dropped. Batched — a handful of queries regardless of count.
    """
    ids = [cid for cid in channel_ids if cid]
    if not ids:
        return []

    cr = aliased(ChannelRead)
    rows = db.execute(
        select(
            Channel.channel_id,
            Channel.name,
            Channel.type,
            Channel.last_message_id,
            Channel.server_id,
            Channel.category_id,
            Channel.deleted_at,
            Server.name.label("server_name"),
            ServerCategory.name.label("category_name"),
            cr.mention_count,
            cr.last_read_message_id,
        )
        .outerjoin(Server, Server.server_id == Channel.server_id)
        .outerjoin(ServerCategory, ServerCategory.category_id == Channel.category_id)
        .outerjoin(cr, and_(cr.channel_id == Channel.channel_id, cr.user_id == me))
        .where(Channel.channel_id.in_(ids), Channel.deleted_at.is_(None))
    ).all()
    row_by_id = {r.channel_id: r for r in rows}

    # Members for any DM / group-DM in the set (for recipient labels).
    dm_ids = [
        r.channel_id for r in rows if r.type in ("dm", "group_dm")
    ]
    members: dict[int, List[int]] = {cid: [] for cid in dm_ids}
    if dm_ids:
        for m in db.execute(
            select(ChannelMember.channel_id, ChannelMember.user_id).where(
                ChannelMember.channel_id.in_(dm_ids),
                ChannelMember.user_id != me,
            )
        ).all():
            members[m.channel_id].append(m.user_id)
    all_recip_ids = {uid for lst in members.values() for uid in lst}
    user_rows = (
        {
            r.user_id: r
            for r in db.execute(
                select(
                    User.user_id,
                    User.username,
                    User.display_name,
                    User.avatar_url,
                    User.status,
                ).where(User.user_id.in_(all_recip_ids))
            ).all()
        }
        if all_recip_ids
        else {}
    )

    out: List[QuickSwitcherResult] = []
    seen: set[int] = set()
    for cid in ids:
        if cid in seen:
            continue
        seen.add(cid)
        row = row_by_id.get(cid)
        if row is None:
            continue
        if row.type == "dm":
            recips = members.get(cid, [])
            u = user_rows.get(recips[0]) if recips else None
            if u is None:
                continue
            out.append(
                QuickSwitcherResult(
                    type="user",
                    channel_id=cid,
                    user_id=u.user_id,
                    username=u.username,
                    display_name=u.display_name,
                    avatar_url=u.avatar_url,
                    status=u.status,
                    name=u.display_name or u.username,
                    mention_count=row.mention_count or 0,
                    unread=_is_unread(row.last_message_id, row.last_read_message_id),
                )
            )
        elif row.type == "group_dm":
            recips = members.get(cid, [])
            label = row.name or ", ".join(
                (user_rows[uid].display_name or user_rows[uid].username)
                for uid in recips
                if uid in user_rows
            ) or "Group DM"
            out.append(
                QuickSwitcherResult(
                    type="group_dm",
                    channel_id=cid,
                    name=label,
                    channel_type="group_dm",
                    recipient_ids=recips,
                    mention_count=row.mention_count or 0,
                    unread=_is_unread(row.last_message_id, row.last_read_message_id),
                )
            )
        else:
            result_type = (
                "voice_channel" if row.type in VOICE_CHANNEL_TYPES else "text_channel"
            )
            out.append(
                QuickSwitcherResult(
                    type=result_type,
                    channel_id=cid,
                    name=row.name,
                    channel_type=row.type,
                    category_name=row.category_name,
                    server_id=row.server_id,
                    server_name=row.server_name,
                    mention_count=row.mention_count or 0,
                    unread=_is_unread(row.last_message_id, row.last_read_message_id),
                )
            )
    return out


# ── ranking ──────────────────────────────────────────────────────────────────


def _match_name(r: QuickSwitcherResult) -> str:
    if r.type == "user":
        return r.display_name or r.username or ""
    return r.name or r.server_name or ""


def _rank(results: List[QuickSwitcherResult], q: str) -> List[QuickSwitcherResult]:
    """Stable rank: prefix match → earliest match position → type priority → name length."""

    def key(r: QuickSwitcherResult) -> tuple[object, ...]:
        name = _norm(_match_name(r))
        priority = _TYPE_PRIORITY.get(r.type, 9)
        if not q:
            # No query (bare prefix listing): unread first, then type, then name.
            return (0 if r.unread else 1, priority, name)
        idx = name.find(q)
        no_match = 1 if idx < 0 else 0
        not_prefix = 0 if idx == 0 else 1
        return (no_match, not_prefix, idx if idx >= 0 else 9_999, priority, len(name))

    return sorted(results, key=key)


# ── public entrypoint ─────────────────────────────────────────────────────────


def search(
    db: Session,
    me: int,
    *,
    query: str = "",
    filter_type: str = "all",
    recent_channel_ids: Optional[Sequence[int]] = None,
    limit: int = 50,
) -> QuickSwitcherResponse:
    """Run the Quick Switcher search.

    ``filter_type`` is one of ``all`` / ``text`` / ``voice`` / ``user`` / ``guild``
    (the client maps the ``# ! @ *`` prefixes onto these). ``query`` is already
    prefix-stripped and trimmed by the caller.
    """
    q = (query or "").strip().lower()
    default_view = not q and filter_type == "all"
    server_ids = my_server_ids(db, me)

    if default_view:
        recent_ids = list(recent_channel_ids or [])
        if not recent_ids:
            recent_ids = _recent_read_channel_ids(db, me, limit)
        previous = _resolve_channels(db, me, recent_ids)[:limit]
        mentions = _resolve_channels(db, me, _mention_channel_ids(db, me, limit))[:limit]
        return QuickSwitcherResponse(
            default_view=True, previous_channels=previous, mentions=mentions, results=[]
        )

    results: List[QuickSwitcherResult] = []
    if filter_type in ("all", "text"):
        results += _search_server_channels(db, me, server_ids, TEXT_CHANNEL_TYPES, q)
    if filter_type in ("all", "voice"):
        results += _search_server_channels(db, me, server_ids, VOICE_CHANNEL_TYPES, q)
    if filter_type in ("all", "guild"):
        results += _search_guilds(db, server_ids, q)
    if filter_type in ("all", "user"):
        results += _search_users(db, me, server_ids, q)
        groups = _my_group_dms(db, me)
        if q:
            groups = [g for g in groups if q in _norm(g.name)]
        results += groups

    ranked = _rank(results, q)[:limit]
    return QuickSwitcherResponse(
        default_view=False, previous_channels=[], mentions=[], results=ranked
    )
