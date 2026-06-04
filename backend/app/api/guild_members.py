"""Discord-shaped guild-member endpoints."""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, exists, func, select
from sqlalchemy.orm import Session

from app.api._serialize import serialize_messages
from app.api.deps import (
    DbSession,
    assert_can_manage_member,
    assert_can_manage_role,
    require_guild_permission,
    resolve_user_id,
)
from app.config import settings
from app.models.channels import Channel
from app.models.invites import Invite
from app.models.messages import Message, MessageAttachment
from app.models.rbac import Role, UserRole
from app.models.servers import Server, ServerCategory, ServerMember
from app.models.social import UserNote
from app.models.users import User
from app.schemas.common import ErrorResponse
from app.schemas.rbac import EffectivePermissionsResponse
from app.schemas.servers import (
    ActivityChannelInfo,
    GuildMemberCountResponse,
    GuildMemberPatch,
    GuildMemberResponse,
    GuildPruneResponse,
    InviterSummary,
    MemberActivityResponse,
    MemberMessagesResponse,
    MemberRole,
)
from app.services import audit_service, permission_service

router = APIRouter(tags=["GuildMembers"])


def _prunable_members(
    db: Session, guild_id: int, days: int, include_roles: set[int]
) -> List[ServerMember]:
    """Inactive members eligible for pruning: not the owner, last seen longer
    than ``days`` ago (NULL = never seen → eligible), and either roleless or
    holding only roles in ``include_roles`` (Discord's "just these roles")."""
    cutoff = datetime.utcnow() - timedelta(days=days)
    server = db.get(Server, guild_id)
    owner_id = server.owner_id if server is not None else None

    roles_by_user: dict[int, set[int]] = defaultdict(set)
    for uid, rid in db.execute(
        select(UserRole.user_id, UserRole.role_id).where(UserRole.server_id == guild_id)
    ).all():
        roles_by_user[uid].add(rid)

    out: List[ServerMember] = []
    for m in db.execute(
        select(ServerMember).where(ServerMember.server_id == guild_id)
    ).scalars():
        if owner_id is not None and m.user_id == owner_id:
            continue
        if m.last_seen_at is not None and m.last_seen_at >= cutoff:
            continue  # seen recently
        member_roles = roles_by_user.get(m.user_id, set())
        if member_roles and not member_roles.issubset(include_roles):
            continue  # has a role outside the selected set
        out.append(m)
    return out


def _parse_include_roles(raw: Optional[str]) -> set[int]:
    if not raw:
        return set()
    out: set[int] = set()
    for part in raw.split(","):
        part = part.strip()
        if part.isdigit():
            out.add(int(part))
    return out


def _get_member_or_404(db: Session, guild_id: int, user_id: int) -> ServerMember:
    member = db.execute(
        select(ServerMember).where(
            ServerMember.server_id == guild_id, ServerMember.user_id == user_id
        )
    ).scalar_one_or_none()
    if member is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Member not found."
        )
    return member


def _member_roles(db: Session, guild_id: int, user_id: int) -> List[MemberRole]:
    """The member's assigned roles in this guild, highest position first."""
    rows = db.execute(
        select(Role.role_id, Role.name, Role.color, Role.position)
        .join(UserRole, UserRole.role_id == Role.role_id)
        .where(UserRole.server_id == guild_id, UserRole.user_id == user_id)
        .order_by(Role.position.desc())
    ).all()
    return [
        MemberRole(role_id=r.role_id, name=r.name, color=r.color, position=r.position)
        for r in rows
    ]


@router.get(
    "/guilds/{guild_id}/members",
    response_model=List[GuildMemberResponse],
    summary="List members of a guild",
    description=(
        "Returns up to ``limit`` members, cursored by ``after`` (member_id). "
        "Discord's wire limit is 1–1000; we default to 100 so the right-side "
        "member panel renders the full small-guild roster in one call. Each "
        "row is bulk-hydrated with the user's display_name / avatar / status "
        "and their highest colored role (used to color the name).\n\n"
        "**Channel scoping:** pass ``channel_id`` to scope the roster to a "
        "single channel — members whose effective permissions do **not** "
        "include `view_channels` for that channel are excluded (the guild owner "
        "and ADMINISTRATORs are always included). This powers the right-side "
        "member panel, which only shows members who can actually see the "
        "channel being viewed. Filtering happens **after** the `limit`/cursor, "
        "so a scoped page may return fewer than `limit` rows."
    ),
    response_description="Array of hydrated member objects.",
    responses={
        200: {"description": "OK."},
        404: {"description": "channel_id not found in this guild.", "model": ErrorResponse},
    },
)
def list_members(
    guild_id: int,
    db: Session = DbSession,
    limit: int = Query(default=100, ge=1, le=1000),
    after: int = Query(
        default=0,
        ge=0,
        description=(
            "Cursor: return members whose member_id is greater than this. Used "
            "by the right-side member panel for forward-only paging."
        ),
    ),
    offset: int = Query(
        default=0,
        ge=0,
        description=(
            "Zero-based row offset for page-numbered access (Server Settings → "
            "Members). Applied after the `after` cursor; pair with `limit` and "
            "`GET .../members/count` to render numbered pages."
        ),
    ),
    channel_id: Optional[int] = Query(
        default=None,
        description=(
            "Optional channel scope. When set, only members who can "
            "`view_channels` in this channel are returned (owner / "
            "ADMINISTRATOR always included). Must belong to this guild (404 "
            "otherwise). Filtering is applied after `limit`/`offset`."
        ),
    ),
) -> List[GuildMemberResponse]:
    rows = list(
        db.execute(
            select(ServerMember)
            .where(ServerMember.server_id == guild_id, ServerMember.member_id > after)
            .order_by(ServerMember.member_id)
            .offset(offset)
            .limit(limit)
        ).scalars()
    )
    if not rows:
        return []

    # Channel-scoped member list: drop members who can't view the channel.
    if channel_id is not None:
        channel = db.get(Channel, channel_id)
        if channel is None or channel.server_id != guild_id:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Channel not found in this guild.",
            )
        visible = permission_service.members_who_can_view(
            db, guild_id, channel_id, [m.user_id for m in rows]
        )
        rows = [m for m in rows if m.user_id in visible]
        if not rows:
            return []

    # ── Bulk-load users for every member in the page (constant query count). ──
    user_ids = {m.user_id for m in rows}
    users = {
        u.user_id: u
        for u in db.execute(select(User).where(User.user_id.in_(user_ids))).scalars()
    }

    # ── Highest colored role (name color) + highest hoisted role (member-list
    #    section) per user — both derive from the same position-ordered scan of
    #    this guild's roles, so fetch once and split in a single pass. ─────────
    colors: dict[int, str] = {}
    hoist_roles: dict[int, MemberRole] = {}
    for uid, rid, rname, rcolor, rpos, rhoist in db.execute(
        select(
            UserRole.user_id,
            Role.role_id,
            Role.name,
            Role.color,
            Role.position,
            Role.hoist,
        )
        .join(Role, Role.role_id == UserRole.role_id)
        .where(
            UserRole.server_id == guild_id,
            UserRole.user_id.in_(user_ids),
        )
        .order_by(Role.position.desc())
    ).all():
        # First colored row per user = highest-positioned colored role.
        if uid not in colors and rcolor != 0:
            colors[uid] = f"#{rcolor & 0xFFFFFF:06x}"
        # First hoisted row per user = highest-positioned hoisted role.
        if uid not in hoist_roles and rhoist:
            hoist_roles[uid] = MemberRole(
                role_id=rid, name=rname, color=rcolor, position=rpos
            )

    # ── Owner detection (guild.owner_id is the single source of truth) ───────
    server = db.get(Server, guild_id)
    owner_id = server.owner_id if server is not None else None

    # ── Per-member role ids for the page (one query; excludes @everyone) ─────
    roles_by_user: dict[int, list[int]] = defaultdict(list)
    for uid, rid in db.execute(
        select(UserRole.user_id, UserRole.role_id).where(
            UserRole.server_id == guild_id, UserRole.user_id.in_(user_ids)
        )
    ).all():
        roles_by_user[uid].append(rid)

    out: List[GuildMemberResponse] = []
    for m in rows:
        u = users.get(m.user_id)
        out.append(
            GuildMemberResponse(
                member_id=m.member_id,
                server_id=m.server_id,
                user_id=m.user_id,
                nickname=m.nickname,
                pronouns=m.pronouns,
                bio=m.bio,
                avatar_url=m.avatar_url,
                joined_at=m.joined_at,
                pending_verification=m.pending_verification,
                join_method=m.join_method,
                join_source_id=m.join_source_id,
                username=u.username if u is not None else None,
                display_name=u.display_name if u is not None else None,
                user_avatar_url=u.avatar_url if u is not None else None,
                status=u.status if u is not None else None,
                user_created_at=u.account_created_at if u is not None else None,
                top_role_color=colors.get(m.user_id),
                is_owner=(owner_id is not None and m.user_id == owner_id),
                hoist_role=hoist_roles.get(m.user_id),
                role_ids=roles_by_user.get(m.user_id, []),
            )
        )
    return out


@router.get(
    "/guilds/{guild_id}/members/count",
    response_model=GuildMemberCountResponse,
    summary="Count members in a guild",
    description=(
        "Returns the total member count for the guild.\n\n"
        "**Business Context:** The Server Settings → Members table pages through "
        "members with `offset` + `limit`; it needs this grand total to render "
        "`Showing N of <total>` and the numbered page buttons.\n\n"
        "**Side Effects:** None — read-only.\n\n"
        "_Declared before `/members/{user_id}` so the literal `count` segment is "
        "not captured as a `user_id`._"
    ),
    response_description="The guild's total member count.",
    responses={200: {"description": "OK."}},
)
def count_members(guild_id: int, db: Session = DbSession) -> GuildMemberCountResponse:
    total = db.execute(
        select(func.count())
        .select_from(ServerMember)
        .where(ServerMember.server_id == guild_id)
    ).scalar_one()
    return GuildMemberCountResponse(count=int(total))


@router.get(
    "/guilds/{guild_id}/prune",
    response_model=GuildPruneResponse,
    summary="Count members a prune would remove (dry-run)",
    description=(
        "Returns how many members would be removed by a prune with the given "
        "criteria — **does not** remove anyone.\n\n"
        "**Business Context:** Backs the live `Pruning will kick N members…` "
        "count in the Server Settings → Members prune dialog.\n\n"
        "**Criteria:** a member is counted when they are not the owner, were "
        "last seen more than `days` days ago (or never), and are either roleless "
        "or hold only roles listed in `include_roles`."
    ),
    response_description="The number of members matching the prune criteria.",
    responses={200: {"description": "OK."}},
)
def prune_count(
    guild_id: int,
    db: Session = DbSession,
    days: int = Query(
        default=7,
        ge=1,
        le=30,
        description="Inactivity threshold in days (Discord allows 1–30; the UI uses 7 or 30).",
    ),
    include_roles: Optional[str] = Query(
        default=None,
        description=(
            "Comma-separated role ids to ALSO include — members holding only "
            "these roles are pruned too. Omit to prune roleless members only."
        ),
    ),
) -> GuildPruneResponse:
    members = _prunable_members(db, guild_id, days, _parse_include_roles(include_roles))
    return GuildPruneResponse(pruned=len(members))


@router.post(
    "/guilds/{guild_id}/prune",
    response_model=GuildPruneResponse,
    summary="Prune (kick) inactive members",
    description=(
        "Removes members matching the prune criteria (same as the `GET` dry-run) "
        "from the guild, along with their role assignments. Pruned members can "
        "rejoin with a new invite.\n\n"
        "**Side Effects:** Deletes `server_members` + `user_roles` rows for each "
        "pruned member. Never removes the owner."
    ),
    response_description="The number of members removed.",
    responses={
        200: {"description": "OK — members pruned."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
    },
)
def prune_members(
    guild_id: int,
    db: Session = DbSession,
    days: int = Query(default=7, ge=1, le=30, description="Inactivity threshold in days."),
    include_roles: Optional[str] = Query(
        default=None, description="Comma-separated role ids to also include."
    ),
    _g: Server = Depends(require_guild_permission("kick_members")),
) -> GuildPruneResponse:
    members = _prunable_members(db, guild_id, days, _parse_include_roles(include_roles))
    for m in members:
        audit_service.record_member_action(
            db,
            guild_id=guild_id,
            actor_id=settings.current_user_id,
            target_user_id=m.user_id,
            action_type="member_kick",
            reason="Pruned for inactivity",
        )
        db.delete(m)
        db.execute(
            delete(UserRole).where(
                UserRole.server_id == guild_id, UserRole.user_id == m.user_id
            )
        )
    db.commit()
    return GuildPruneResponse(pruned=len(members))


@router.get(
    "/guilds/{guild_id}/members/{user_id}",
    response_model=GuildMemberResponse,
    summary="Get a guild member",
    description="Fetches one member by ``user_id`` (or ``@me``).",
    response_description="The member object.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Member not found.", "model": ErrorResponse},
    },
)
def get_member(guild_id: int, user_id: str, db: Session = DbSession) -> GuildMemberResponse:
    resolved = resolve_user_id(user_id)
    member = _get_member_or_404(db, guild_id, resolved)
    resp = GuildMemberResponse.model_validate(member)
    resp.roles = _member_roles(db, guild_id, resolved)
    # `role_ids` is the id-only projection of the same assigned-role set —
    # derive it from `roles` rather than issuing a second query.
    resp.role_ids = [r.role_id for r in resp.roles]
    user = db.get(User, resolved)
    if user is not None:
        resp.user_created_at = user.account_created_at
    # "Invited by" (Mod View Account section) — resolve the join invite code to
    # its creator. Single-fetch only; the bulk list omits this to avoid N+1.
    resp.inviter = _resolve_inviter(db, guild_id, member.join_source_id)
    return resp


def _resolve_inviter(db: Session, guild_id: int, code: Optional[str]) -> Optional[InviterSummary]:
    """Resolve a member's join invite ``code`` → the inviter user, for Mod
    View's "Invited by". Returns None for manual joins or unresolvable codes."""
    if not code:
        return None
    invite = db.execute(
        select(Invite).where(Invite.server_id == guild_id, Invite.code == code)
    ).scalar_one_or_none()
    if invite is None or invite.inviter_id is None:
        return None
    u = db.get(User, invite.inviter_id)
    if u is None:
        return None
    return InviterSummary(
        user_id=u.user_id,
        username=u.username,
        display_name=u.display_name,
        avatar_url=u.avatar_url,
    )


@router.get(
    "/guilds/{guild_id}/members/{user_id}/activity",
    response_model=MemberActivityResponse,
    summary="Get a member's message activity in a guild",
    description=(
        "Counts the member's messages in this guild — total, how many contain a "
        "link, and how many have an attachment (media).\n\n"
        "**Business Context:** Backs the Server Settings → Members → Mod View "
        "'Server Activity' section.\n\n"
        "**Side Effects:** None — read-only. Counts only this guild's channels "
        "and excludes soft-deleted messages."
    ),
    response_description="Message / link / media counts for the member in this guild.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Member not found.", "model": ErrorResponse},
    },
)
def get_member_activity(
    guild_id: int, user_id: str, db: Session = DbSession
) -> MemberActivityResponse:
    target = resolve_user_id(user_id)
    _get_member_or_404(db, guild_id, target)
    guild_channels = select(Channel.channel_id).where(Channel.server_id == guild_id)
    base = (
        select(func.count())
        .select_from(Message)
        .where(
            Message.user_id == target,
            Message.channel_id.in_(guild_channels),
            Message.deleted_at.is_(None),
        )
    )
    messages = int(db.execute(base).scalar_one())
    links = int(db.execute(base.where(Message.content.like("%http%"))).scalar_one())
    # Correlated EXISTS (scoped to the member's already-filtered messages) — avoids
    # scanning the whole message_attachments table that a bare `IN (SELECT …)` would.
    media = int(
        db.execute(
            base.where(
                exists().where(MessageAttachment.message_id == Message.message_id)
            )
        ).scalar_one()
    )
    return MemberActivityResponse(messages=messages, links=links, media=media)


@router.get(
    "/guilds/{guild_id}/members/{user_id}/messages",
    response_model=MemberMessagesResponse,
    summary="List a member's messages in a guild (paginated)",
    description=(
        "Lists the member's messages in this guild, newest-first and fully "
        "hydrated (author / attachments / reply reference / poll) — the same "
        "shape as the channel feed so the Mod View renders them identically.\n\n"
        "**Business Context:** Backs the Server Settings → Members → Mod View "
        "'Server Activity' drill-down (clicking Messages / Links / Media).\n\n"
        "**Filtering:** `filter=all` (default) every message; `links` only those "
        "containing a URL; `media` only those with an attachment — matching the "
        "counts shown on the Server Activity rows.\n\n"
        "**Pagination:** numbered — `page` (1-based) × `limit` (default 25). The "
        "response carries `total` / `pages` plus a `channels` lookup the client "
        "uses to render the per-channel-run headers.\n\n"
        "**Side Effects:** None — read-only. Counts only this guild's channels and "
        "excludes soft-deleted messages."
    ),
    response_description="A page of the member's hydrated messages + pagination + channel lookup.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Member not found.", "model": ErrorResponse},
    },
)
def list_member_messages(
    guild_id: int,
    user_id: str,
    db: Session = DbSession,
    kind: str = Query(
        default="all",
        alias="filter",
        pattern="^(all|links|media)$",
        description="Which messages to include: `all`, `links` (contain a URL), or `media` (have an attachment).",
    ),
    page: int = Query(default=1, ge=1, description="1-based page number."),
    limit: int = Query(
        default=25, ge=1, le=100, description="Messages per page (1–100, default 25)."
    ),
) -> MemberMessagesResponse:
    target = resolve_user_id(user_id)
    _get_member_or_404(db, guild_id, target)
    guild_channels = select(Channel.channel_id).where(Channel.server_id == guild_id)
    count_stmt = (
        select(func.count())
        .select_from(Message)
        .where(
            Message.user_id == target,
            Message.channel_id.in_(guild_channels),
            Message.deleted_at.is_(None),
        )
    )
    row_stmt = select(Message).where(
        Message.user_id == target,
        Message.channel_id.in_(guild_channels),
        Message.deleted_at.is_(None),
    )
    if kind == "links":
        link_cond = Message.content.like("%http%")
        count_stmt = count_stmt.where(link_cond)
        row_stmt = row_stmt.where(link_cond)
    elif kind == "media":
        # Correlated EXISTS — matches the Server Activity media count exactly.
        media_cond = exists().where(MessageAttachment.message_id == Message.message_id)
        count_stmt = count_stmt.where(media_cond)
        row_stmt = row_stmt.where(media_cond)

    total = int(db.execute(count_stmt).scalar_one())
    pages = (total + limit - 1) // limit
    rows = list(
        db.execute(
            row_stmt.order_by(Message.message_id.desc())
            .offset((page - 1) * limit)
            .limit(limit)
        )
        .scalars()
        .all()
    )
    items = serialize_messages(db, rows, settings.current_user_id)

    # Channel lookup for the per-channel-run headers (name + the category/section
    # the channel sits in). Only the channels appearing on this page.
    channels: dict[str, ActivityChannelInfo] = {}
    chan_ids = {m.channel_id for m in rows}
    if chan_ids:
        for ch, category_name in db.execute(
            select(Channel, ServerCategory.name)
            .outerjoin(
                ServerCategory, Channel.category_id == ServerCategory.category_id
            )
            .where(Channel.channel_id.in_(chan_ids))
        ).all():
            channels[str(ch.channel_id)] = ActivityChannelInfo(
                channel_id=ch.channel_id,
                name=ch.name,
                type=ch.type,
                category_id=ch.category_id,
                category_name=category_name,
            )

    return MemberMessagesResponse(
        items=items, total=total, page=page, pages=pages, channels=channels
    )


@router.patch(
    "/guilds/{guild_id}/members/{user_id}",
    response_model=GuildMemberResponse,
    summary="Modify a member (nickname / avatar / bio)",
    description="Updates per-server nickname, avatar override, or bio. ``@me`` accepted.",
    response_description="The updated member.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Member not found.", "model": ErrorResponse},
    },
)
def patch_member(
    guild_id: int,
    user_id: str,
    payload: GuildMemberPatch,
    db: Session = DbSession,
) -> GuildMemberResponse:
    target = resolve_user_id(user_id)
    member = _get_member_or_404(db, guild_id, target)
    data = payload.model_dump(exclude_unset=True)
    is_self = target == settings.current_user_id
    uid = settings.current_user_id

    # Timeout (communication_disabled_until) is a moderation action.
    if "communication_disabled_until" in data:
        if not permission_service.has_guild_permission(db, guild_id, uid, "timeout_members"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Missing permission: timeout_members.",
            )
        assert_can_manage_member(db, guild_id, target)

    # Nickname / profile fields.
    profile_fields = {"nickname", "pronouns", "avatar_url", "bio"}
    if data.keys() & profile_fields:
        if is_self:
            if "nickname" in data and not permission_service.has_guild_permission(
                db, guild_id, uid, "change_nickname"
            ):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Missing permission: change_nickname.",
                )
        else:
            if not permission_service.has_guild_permission(db, guild_id, uid, "manage_nicknames"):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Missing permission: manage_nicknames.",
                )
            assert_can_manage_member(db, guild_id, target)

    old_nick = member.nickname
    for field, value in data.items():
        setattr(member, field, value)

    # Setting a server nickname for ANOTHER member records this guild as the
    # source server on the current user's note row (first-set-wins), so the DM
    # header can surface that nickname after "AKA". Only links when an actual
    # nickname is set (a cleared/blank nick doesn't claim the slot).
    if not is_self and data.get("nickname"):
        note = db.get(UserNote, (uid, target))
        if note is None:
            db.add(
                UserNote(
                    author_id=uid,
                    target_id=target,
                    note="",
                    source_server_id=guild_id,
                )
            )
        elif note.source_server_id is None:
            note.source_server_id = guild_id

    # Audit (Mod View Moderator Action Log) — timeout + nickname-by-moderator.
    actor = settings.current_user_id
    if "communication_disabled_until" in data:
        until = data["communication_disabled_until"]
        if until is None:
            audit_service.record_member_action(
                db, guild_id=guild_id, actor_id=actor, target_user_id=target,
                action_type="member_timeout_remove",
            )
        else:
            audit_service.record_member_action(
                db, guild_id=guild_id, actor_id=actor, target_user_id=target,
                action_type="member_timeout",
                changes=[{"key": "communication_disabled_until", "new_value": until.isoformat()}],
            )
    if not is_self and "nickname" in data:
        audit_service.record_member_action(
            db, guild_id=guild_id, actor_id=actor, target_user_id=target,
            action_type="member_nick_update",
            changes=[{"key": "nick", "old_value": old_nick, "new_value": data["nickname"]}],
        )

    db.commit()
    db.refresh(member)
    resp = GuildMemberResponse.model_validate(member)
    resp.role_ids = permission_service.get_member_role_ids(db, guild_id, member.user_id)
    return resp


@router.delete(
    "/guilds/{guild_id}/members/@me",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Leave a guild",
    description=(
        "Removes the current user from the guild (deletes their `server_member` "
        "row). Distinct from kicking — requires no permission, only membership. "
        "**Side effects:** the membership row is deleted; the guild disappears "
        "from the user's server rail. **Errors:** `403` if the current user is "
        "the guild owner (owners must transfer ownership or delete the guild "
        "instead); `404` if not a member."
    ),
    response_description="No content.",
    responses={
        204: {"description": "Left the guild."},
        403: {"description": "Owners cannot leave their own guild.", "model": ErrorResponse},
        404: {"description": "Not a member of this guild.", "model": ErrorResponse},
    },
)
def leave_guild(guild_id: int, db: Session = DbSession) -> None:
    me = settings.current_user_id
    guild = db.get(Server, guild_id)
    if guild is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Guild not found."
        )
    if guild.owner_id == me:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Owners cannot leave their own guild — transfer ownership or delete it.",
        )
    member = _get_member_or_404(db, guild_id, me)
    db.delete(member)
    db.commit()


@router.delete(
    "/guilds/{guild_id}/members/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Kick a member",
    description="Removes the member from the guild (deletes the row).",
    response_description="No content.",
    responses={
        204: {"description": "Kicked."},
        404: {"description": "Member not found.", "model": ErrorResponse},
    },
)
def kick_member(
    guild_id: int,
    user_id: str,
    db: Session = DbSession,
    _guild: Server = Depends(require_guild_permission("kick_members")),
) -> None:
    target = resolve_user_id(user_id)
    member = _get_member_or_404(db, guild_id, target)
    if target == settings.current_user_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot kick yourself (leave the guild instead).",
        )
    assert_can_manage_member(db, guild_id, target)
    audit_service.record_member_action(
        db,
        guild_id=guild_id,
        actor_id=settings.current_user_id,
        target_user_id=target,
        action_type="member_kick",
    )
    db.delete(member)
    db.commit()


@router.put(
    "/guilds/{guild_id}/members/{user_id}/roles/{role_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Add a role to a member",
    description=(
        "**Business Context.** Assigns the guild role `role_id` to the member. "
        "Backs the member-profile popout's Add-role picker.\n\n"
        "**Side Effects.** Inserts a `user_roles` row (no-op if the member "
        "already has the role — idempotent). The member's `roles` / `hoist_role` "
        "/ `top_role_color` then reflect the new role.\n\n"
        "**Error Cases.** `404` if the member or the role does not exist."
    ),
    response_description="No content.",
    responses={204: {"description": "Role added."}, 404: {"description": "Not found.", "model": ErrorResponse}},
)
def add_member_role(
    guild_id: int,
    user_id: str,
    role_id: int,
    db: Session = DbSession,
    _guild: Server = Depends(require_guild_permission("manage_roles")),
) -> None:
    target_uid = resolve_user_id(user_id)
    _get_member_or_404(db, guild_id, target_uid)
    role = db.get(Role, role_id)
    if role is None or role.server_id != guild_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Role not found."
        )
    assert_can_manage_role(db, guild_id, role)
    assert_can_manage_member(db, guild_id, target_uid)
    existing = db.get(UserRole, (target_uid, role_id))
    if existing is None:
        db.add(UserRole(user_id=target_uid, role_id=role_id, server_id=guild_id))
        audit_service.record_member_action(
            db,
            guild_id=guild_id,
            actor_id=settings.current_user_id,
            target_user_id=target_uid,
            action_type="member_role_update",
            changes=[{"key": "$add", "new_value": [{"id": role.role_id, "name": role.name}]}],
        )
        db.commit()


@router.delete(
    "/guilds/{guild_id}/members/{user_id}/roles/{role_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Remove a role from a member",
    description=(
        "**Business Context.** Removes the guild role `role_id` from the member. "
        "Backs removing a role chip in the member-profile popout.\n\n"
        "**Side Effects.** Deletes the `user_roles` row. Idempotent — returns "
        "`204` even when the member doesn't have the role (or isn't a member); "
        "there is no error path. The member's `roles` / `hoist_role` / "
        "`top_role_color` then drop the role."
    ),
    response_description="No content.",
    responses={204: {"description": "Role removed (or already absent — idempotent)."}},
)
def remove_member_role(
    guild_id: int,
    user_id: str,
    role_id: int,
    db: Session = DbSession,
    _guild: Server = Depends(require_guild_permission("manage_roles")),
) -> None:
    target_uid = resolve_user_id(user_id)
    user_role = db.get(UserRole, (target_uid, role_id))
    if user_role is None or user_role.server_id != guild_id:
        return
    role = db.get(Role, role_id)
    if role is not None:
        assert_can_manage_role(db, guild_id, role)
    assert_can_manage_member(db, guild_id, target_uid)
    db.delete(user_role)
    audit_service.record_member_action(
        db,
        guild_id=guild_id,
        actor_id=settings.current_user_id,
        target_user_id=target_uid,
        action_type="member_role_update",
        changes=[
            {
                "key": "$remove",
                "new_value": [{"id": role_id, "name": role.name if role else str(role_id)}],
            }
        ],
    )
    db.commit()


@router.get(
    "/guilds/{guild_id}/members/{user_id}/permissions",
    response_model=EffectivePermissionsResponse,
    summary="Get a member's effective server-level permissions",
    description=(
        "Computes the member's effective **server-level** permissions — the OR of "
        "every role they hold (including the implicit @everyone), with guild owner "
        "and the ``administrator`` permission folding to the full set. ``@me`` is "
        "accepted. Feeds UI gating + external graders. See `docs/PERMISSIONS.md`."
    ),
    response_description="The effective permission bitfield (decimal string) + decoded keys.",
    responses={
        200: {"description": "OK."},
        404: {"description": "Member not found.", "model": ErrorResponse},
    },
)
def get_member_permissions(
    guild_id: int, user_id: str, db: Session = DbSession
) -> EffectivePermissionsResponse:
    target = resolve_user_id(user_id)
    _get_member_or_404(db, guild_id, target)
    bits, is_owner, is_admin = permission_service.compute_base_permissions_detailed(
        db, guild_id, target
    )
    return EffectivePermissionsResponse(
        bits=str(bits),
        permissions=permission_service.decode_bits(db, bits),
        is_owner=is_owner,
        is_admin=is_admin,
    )
