"""Discord-style permission resolution + role hierarchy.

Pure functions over a sync ``Session``. Permission bitfields are Python ``int``
(arbitrary precision); on the wire they are decimal strings (the DB stores
``roles.permissions_bits`` / overwrite ``allow_bits`` / ``deny_bits`` as TEXT).

The 50-entry permission catalog is static (seeded once by ``0002_seed_lookups``)
so its key↔bit map is cached for the process lifetime after the first query.

Canonical model + the exact algorithm live in ``docs/PERMISSIONS.md`` — keep
that doc in sync with this module.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime
from typing import Iterable, Optional

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models.channels import Channel, ChannelPermissionOverwrite
from app.models.rbac import Permission, Role, UserRole
from app.models.servers import Server, ServerMember

# ── Catalog cache (static across the process; the catalog never changes) ──────
_KEY_TO_BIT: Optional[dict[str, int]] = None
_ALL_PERMISSIONS: int = 0


def _catalog(db: Session) -> dict[str, int]:
    global _KEY_TO_BIT, _ALL_PERMISSIONS
    if _KEY_TO_BIT is None:
        rows = db.execute(select(Permission.key, Permission.bit_position)).all()
        _KEY_TO_BIT = {str(r[0]): int(r[1]) for r in rows}
        acc = 0
        for bit in _KEY_TO_BIT.values():
            acc |= 1 << bit
        _ALL_PERMISSIONS = acc
    return _KEY_TO_BIT


def key_to_bit(db: Session, key: str) -> int:
    catalog = _catalog(db)
    try:
        return catalog[key]
    except KeyError as exc:  # pragma: no cover - guards against typos
        raise ValueError(f"Unknown permission key: {key!r}") from exc


def bit_mask(db: Session, key: str) -> int:
    """The single-bit mask for one permission key (``1 << bit_position``)."""
    return 1 << key_to_bit(db, key)


def mask_of(db: Session, keys: Iterable[str]) -> int:
    """OR'd mask of several permission keys."""
    acc = 0
    for key in keys:
        acc |= bit_mask(db, key)
    return acc


def all_permissions(db: Session) -> int:
    """Bitfield with every catalog permission set (owner / admin effective set)."""
    _catalog(db)
    return _ALL_PERMISSIONS


def decode_bits(db: Session, bits: int) -> list[str]:
    """Decode a bitfield into the list of permission keys it grants (bit order)."""
    catalog = _catalog(db)
    bit_to_key = {bit: key for key, bit in catalog.items()}
    return [bit_to_key[b] for b in sorted(bit_to_key) if bits & (1 << b)]


def _int(bits: Optional[str]) -> int:
    """Parse a decimal-string bitfield; tolerate None / empty as 0."""
    if not bits:
        return 0
    try:
        return int(bits)
    except ValueError:
        return 0


# ── Default @everyone permission set ──────────────────────────────────────────
# The 27 flags enabled for @everyone in a fresh server, per the reference
# `component (23).toon`. Everything else (managerial / moderation / admin) is off.
DEFAULT_EVERYONE_KEYS: tuple[str, ...] = (
    "view_channels",
    "create_expressions",
    "create_invite",
    "change_nickname",
    "send_messages",
    "send_messages_in_threads",
    "create_public_threads",
    "create_private_threads",
    "embed_links",
    "attach_files",
    "add_reactions",
    "use_external_emoji",
    "use_external_stickers",
    "mention_everyone",
    "read_message_history",
    "send_voice_messages",
    "create_polls",
    "connect",
    "speak",
    "video",
    "use_external_sounds",
    "use_voice_activity",
    "set_voice_channel_status",
    "use_application_commands",
    "use_activities",
    "use_external_apps",
    "create_events",
)


def default_everyone_bits(db: Session) -> int:
    """The default ``@everyone`` ``permissions_bits`` for a freshly-created guild."""
    return mask_of(db, DEFAULT_EVERYONE_KEYS)


# ── Channel-applicable permission subset ──────────────────────────────────────
# Permissions valid as a CHANNEL or CATEGORY overwrite (Discord's channel-scoped
# set). Server-only managerial perms — kick/ban/timeout, manage_server,
# manage_nicknames, (manage_/create_)expressions, change_nickname,
# view_audit_log, (manage_)events, administrator — are NOT overridable per
# channel and are rejected by the overwrite endpoints.
CHANNEL_SCOPED_KEYS: tuple[str, ...] = (
    # general (channel-overridable subset)
    "view_channels",
    "manage_channels",
    "manage_roles",
    "manage_webhooks",
    # membership
    "create_invite",
    # text
    "send_messages",
    "send_messages_in_threads",
    "create_public_threads",
    "create_private_threads",
    "embed_links",
    "attach_files",
    "add_reactions",
    "use_external_emoji",
    "use_external_stickers",
    "mention_everyone",
    "manage_messages",
    "pin_messages",
    "bypass_slowmode",
    "manage_threads",
    "read_message_history",
    "send_tts_messages",
    "send_voice_messages",
    "create_polls",
    # voice
    "connect",
    "speak",
    "video",
    "use_soundboard",
    "use_external_sounds",
    "use_voice_activity",
    "priority_speaker",
    "mute_members",
    "deafen_members",
    "move_members",
    "set_voice_channel_status",
    # stage
    "request_to_speak",
    # apps
    "use_application_commands",
    "use_activities",
    "use_external_apps",
)


def channel_scoped_mask(db: Session) -> int:
    """Bitmask of permissions that may be set as a channel/category overwrite."""
    return mask_of(db, CHANNEL_SCOPED_KEYS)


# ── Role loading ──────────────────────────────────────────────────────────────
def get_member_roles(db: Session, guild_id: int, user_id: int) -> list[Role]:
    """All roles applied to a member, ALWAYS including the @everyone default —
    one query (uses ``idx_user_roles_server``)."""
    return list(
        db.execute(
            select(Role).where(
                Role.server_id == guild_id,
                or_(
                    Role.is_default == 1,
                    Role.role_id.in_(
                        select(UserRole.role_id).where(
                            UserRole.server_id == guild_id,
                            UserRole.user_id == user_id,
                        )
                    ),
                ),
            )
        )
        .scalars()
        .all()
    )


def get_member_role_ids(db: Session, guild_id: int, user_id: int) -> list[int]:
    """Explicitly-assigned role ids (excludes the implicit @everyone)."""
    return list(
        db.execute(
            select(UserRole.role_id).where(
                UserRole.server_id == guild_id, UserRole.user_id == user_id
            )
        )
        .scalars()
        .all()
    )


# ── Base (server-level) permissions ───────────────────────────────────────────
def compute_base_permissions_detailed(
    db: Session,
    guild_id: int,
    user_id: int,
    *,
    guild: Optional[Server] = None,
    roles: Optional[list[Role]] = None,
) -> tuple[int, bool, bool]:
    """Return ``(bits, is_owner, is_admin)``. Owner and ADMINISTRATOR fold to the
    full permission set, but the booleans record *why* before folding."""
    guild = guild if guild is not None else db.get(Server, guild_id)
    if guild is None:
        return 0, False, False
    if guild.owner_id == user_id:
        return all_permissions(db), True, True
    roles = roles if roles is not None else get_member_roles(db, guild_id, user_id)
    perms = 0
    for role in roles:
        perms |= _int(role.permissions_bits)  # OR across roles — grant-only
    if perms & bit_mask(db, "administrator"):
        return all_permissions(db), False, True
    return perms, False, False


def compute_base_permissions(
    db: Session,
    guild_id: int,
    user_id: int,
    *,
    guild: Optional[Server] = None,
    roles: Optional[list[Role]] = None,
) -> int:
    return compute_base_permissions_detailed(
        db, guild_id, user_id, guild=guild, roles=roles
    )[0]


# ── Channel overwrite precedence (shared) ─────────────────────────────────────
def _apply_overwrites(
    base: int,
    everyone_ow: Optional[ChannelPermissionOverwrite],
    role_ows: list[ChannelPermissionOverwrite],
    member_ow: Optional[ChannelPermissionOverwrite],
) -> int:
    """Apply channel permission overwrites to ``base`` in Discord's order:
    1) ``@everyone`` (deny then allow), 2) accumulated role overwrites (OR all
    denies / OR all allows, deny then allow), 3) member-specific overwrite
    (highest precedence). Pure — shared by ``compute_channel_permissions`` and
    the batched ``members_who_can_view`` so the precedence can never drift
    between the two."""
    perms = base
    if everyone_ow is not None:
        perms = (perms & ~_int(everyone_ow.deny_bits)) | _int(everyone_ow.allow_bits)
    if role_ows:
        role_deny = 0
        role_allow = 0
        for ow in role_ows:
            role_deny |= _int(ow.deny_bits)
            role_allow |= _int(ow.allow_bits)
        perms = (perms & ~role_deny) | role_allow
    if member_ow is not None:
        perms = (perms & ~_int(member_ow.deny_bits)) | _int(member_ow.allow_bits)
    return perms


# ── Channel-level permissions ──────────────────────────────────────────────────
def compute_channel_permissions(
    db: Session,
    guild_id: int,
    channel_id: int,
    user_id: int,
    *,
    channel: Optional[Channel] = None,
    member: Optional[ServerMember] = None,
    roles: Optional[list[Role]] = None,
) -> int:
    guild = db.get(Server, guild_id)
    if guild is None:
        return 0
    roles = roles if roles is not None else get_member_roles(db, guild_id, user_id)
    base, is_owner, is_admin = compute_base_permissions_detailed(
        db, guild_id, user_id, guild=guild, roles=roles
    )
    # Owner / admin ignore channel overwrites entirely.
    if is_owner or is_admin:
        return all_permissions(db)

    perms = base
    channel = channel if channel is not None else db.get(Channel, channel_id)

    # Threads resolve against the parent channel unless they carry own overwrites.
    overwrite_channel_id = channel_id
    if channel is not None and channel.parent_channel_id is not None:
        own = db.execute(
            select(ChannelPermissionOverwrite.id)
            .where(ChannelPermissionOverwrite.channel_id == channel_id)
            .limit(1)
        ).first()
        if own is None:
            overwrite_channel_id = channel.parent_channel_id

    role_ids = {role.role_id for role in roles}
    everyone_id = next((role.role_id for role in roles if role.is_default), None)

    overwrites = (
        db.execute(
            select(ChannelPermissionOverwrite).where(
                ChannelPermissionOverwrite.channel_id == overwrite_channel_id,
                or_(
                    ChannelPermissionOverwrite.user_id == user_id,
                    ChannelPermissionOverwrite.role_id.in_(role_ids),
                ),
            )
        )
        .scalars()
        .all()
    )

    everyone_ow: Optional[ChannelPermissionOverwrite] = None
    member_ow: Optional[ChannelPermissionOverwrite] = None
    role_ows: list[ChannelPermissionOverwrite] = []
    for ow in overwrites:
        if ow.user_id == user_id:
            member_ow = ow
        elif ow.role_id == everyone_id:
            everyone_ow = ow
        else:
            role_ows.append(ow)

    # @everyone → role → member precedence (shared with members_who_can_view).
    perms = _apply_overwrites(perms, everyone_ow, role_ows, member_ow)

    # Implicit denials
    view = bit_mask(db, "view_channels")
    if not perms & view:
        return 0
    if not perms & bit_mask(db, "send_messages"):
        perms &= ~mask_of(
            db,
            (
                "send_tts_messages",
                "mention_everyone",
                "embed_links",
                "attach_files",
                "send_voice_messages",
            ),
        )
    if not perms & bit_mask(db, "connect"):
        perms &= ~mask_of(
            db,
            (
                "speak",
                "mute_members",
                "deafen_members",
                "move_members",
                "priority_speaker",
                "use_soundboard",
                "use_voice_activity",
                "video",
                "set_voice_channel_status",
            ),
        )

    # Timeout clamp (non-owner/non-admin already established above)
    member = (
        member
        if member is not None
        else db.execute(
            select(ServerMember).where(
                ServerMember.server_id == guild_id,
                ServerMember.user_id == user_id,
            )
        ).scalar_one_or_none()
    )
    if (
        member is not None
        and member.communication_disabled_until is not None
        and member.communication_disabled_until > datetime.utcnow()
    ):
        perms &= view | bit_mask(db, "read_message_history")

    return perms


# ── Batched channel visibility (member-list scoping) ──────────────────────────
def members_who_can_view(
    db: Session,
    guild_id: int,
    channel_id: int,
    user_ids: Iterable[int],
) -> set[int]:
    """The subset of ``user_ids`` whose effective permissions include
    ``view_channels`` for ``channel_id`` — i.e. who should appear in that
    channel's member list. The guild owner and any ADMINISTRATOR are always
    visible.

    Batched: a constant number of queries regardless of member count (no
    per-member ``compute_channel_permissions`` call → no N+1). Reuses the same
    overwrite precedence (``_apply_overwrites``) and the thread→parent overwrite
    fallback as ``compute_channel_permissions`` so the two never disagree.
    Category overwrites are NOT consulted — category sync is copy-based (see
    ``docs/PERMISSIONS.md`` §3.6), so a channel already carries its own copies of
    the category's overwrites.
    """
    ids = list(dict.fromkeys(user_ids))
    if not ids:
        return set()
    guild = db.get(Server, guild_id)
    if guild is None:
        return set()
    # Reject a missing or cross-guild channel up front: a stale/forged
    # channel_id must NOT fall back to base guild permissions (which would
    # leak the wrong member list). An empty set is the safe answer.
    channel = db.get(Channel, channel_id)
    if channel is None or channel.server_id != guild_id:
        return set()

    view = bit_mask(db, "view_channels")
    admin = bit_mask(db, "administrator")

    # All guild roles (id → role) + the @everyone default's bits/id.
    roles = list(db.execute(select(Role).where(Role.server_id == guild_id)).scalars())
    role_by_id = {r.role_id: r for r in roles}
    everyone = next((r for r in roles if r.is_default), None)
    everyone_bits = _int(everyone.permissions_bits) if everyone is not None else 0
    everyone_id = everyone.role_id if everyone is not None else None

    # Explicit role assignments for just these users (one query).
    roles_by_user: dict[int, list[int]] = defaultdict(list)
    for uid, rid in db.execute(
        select(UserRole.user_id, UserRole.role_id).where(
            UserRole.server_id == guild_id, UserRole.user_id.in_(ids)
        )
    ).all():
        roles_by_user[uid].append(rid)

    # Channel overwrites, resolving thread→parent exactly like
    # compute_channel_permissions (a thread with no own overwrites inherits the
    # parent channel's overwrites).
    overwrite_channel_id = channel_id
    if channel.parent_channel_id is not None:
        own = db.execute(
            select(ChannelPermissionOverwrite.id)
            .where(ChannelPermissionOverwrite.channel_id == channel_id)
            .limit(1)
        ).first()
        if own is None:
            overwrite_channel_id = channel.parent_channel_id

    overwrites = list(
        db.execute(
            select(ChannelPermissionOverwrite).where(
                ChannelPermissionOverwrite.channel_id == overwrite_channel_id
            )
        ).scalars()
    )
    everyone_ow = next(
        (o for o in overwrites if o.role_id is not None and o.role_id == everyone_id),
        None,
    )
    role_ow_by_role = {
        o.role_id: o
        for o in overwrites
        if o.role_id is not None and o.role_id != everyone_id
    }
    member_ow_by_user = {o.user_id: o for o in overwrites if o.user_id is not None}

    visible: set[int] = set()
    for uid in ids:
        if guild.owner_id == uid:
            visible.add(uid)
            continue
        # base = @everyone bits OR'd with the user's explicit role bits.
        base = everyone_bits
        member_role_ids = roles_by_user.get(uid, [])
        for rid in member_role_ids:
            r = role_by_id.get(rid)
            if r is not None:
                base |= _int(r.permissions_bits)
        if base & admin:
            visible.add(uid)
            continue
        role_ows = [
            role_ow_by_role[rid] for rid in member_role_ids if rid in role_ow_by_role
        ]
        perms = _apply_overwrites(
            base, everyone_ow, role_ows, member_ow_by_user.get(uid)
        )
        if perms & view:
            visible.add(uid)
    return visible


# ── Predicates ─────────────────────────────────────────────────────────────────
def has_guild_permission(db: Session, guild_id: int, user_id: int, key: str) -> bool:
    return bool(compute_base_permissions(db, guild_id, user_id) & bit_mask(db, key))


def has_channel_permission(
    db: Session, guild_id: int, channel_id: int, user_id: int, key: str
) -> bool:
    return bool(
        compute_channel_permissions(db, guild_id, channel_id, user_id) & bit_mask(db, key)
    )


# ── Hierarchy ────────────────────────────────────────────────────────────────
_OWNER_RANK = 1 << 62  # outranks any real role position


def highest_role_position(
    db: Session,
    guild_id: int,
    user_id: int,
    *,
    guild: Optional[Server] = None,
    roles: Optional[list[Role]] = None,
) -> int:
    guild = guild if guild is not None else db.get(Server, guild_id)
    if guild is not None and guild.owner_id == user_id:
        return _OWNER_RANK
    roles = roles if roles is not None else get_member_roles(db, guild_id, user_id)
    return max((role.position for role in roles), default=0)


def can_manage_target(
    db: Session, guild_id: int, actor_id: int, target_user_id: int
) -> bool:
    """Whether ``actor`` may kick/ban/role-edit ``target`` (strict hierarchy)."""
    guild = db.get(Server, guild_id)
    if guild is None:
        return False
    if actor_id == guild.owner_id:
        return True
    if target_user_id == guild.owner_id:
        return False
    actor_pos = highest_role_position(db, guild_id, actor_id, guild=guild)
    target_pos = highest_role_position(db, guild_id, target_user_id, guild=guild)
    return actor_pos > target_pos


def can_manage_role_position(
    db: Session, guild_id: int, actor_id: int, role: Role
) -> bool:
    """Whether ``actor`` may edit/move/assign ``role`` (must out-rank it)."""
    guild = db.get(Server, guild_id)
    if guild is None:
        return False
    if actor_id == guild.owner_id:
        return True
    return highest_role_position(db, guild_id, actor_id, guild=guild) > role.position


# ── Seed helper (RL provisioning; not an endpoint) ────────────────────────────
def ensure_role(
    db: Session,
    guild_id: int,
    name: str,
    *,
    permissions_bits: str = "0",
    color: int = 0,
    position: int = 1,
    hoist: int = 0,
    mentionable: int = 0,
    is_default: int = 0,
) -> Role:
    """Idempotently create-or-update a role by ``(server_id, name)``. Lets the RL
    harness provision varied permission levels without tripping the unique name
    constraint. Caller commits."""
    role = db.execute(
        select(Role).where(Role.server_id == guild_id, Role.name == name)
    ).scalar_one_or_none()
    if role is None:
        role = Role(
            server_id=guild_id,
            name=name,
            permissions_bits=permissions_bits,
            color=color,
            position=position,
            hoist=hoist,
            mentionable=mentionable,
            is_default=is_default,
        )
        db.add(role)
        db.flush()
    else:
        role.permissions_bits = permissions_bits
        role.color = color
        role.position = position
        role.hoist = hoist
        role.mentionable = mentionable
    return role
