"""Compact CRUD endpoints for the long-tail Discord domains.

Each section is a small router covering one feature area with Discord-shaped
URLs.  These routers are intentionally light on per-route documentation; the
schemas still carry strict validation, and the routes still respect the same
``ErrorResponse`` envelope as the core routers.
"""

from __future__ import annotations

import json
import secrets
import string
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.api.deps import DbSession, require_guild_permission
from app.config import settings
from app.models.apps import Application
from app.models.audit import AuditLog
from app.models.billing import NitroTier
from app.models.boosts import ServerBoostLevel
from app.models.channels import Channel
from app.models.expressions import StickerPack
from app.models.invites import Invite
from app.models.moderation import Ban
from app.models.notifications import Notification
from app.models.rbac import UserRole
from app.models.servers import Server, ServerMember
from app.models.user_settings import UserSettings
from app.models.users import User
from app.models.voice import VoiceState
from app.schemas.common import ErrorResponse, OrmModel
from app.services import audit_service, notification_service


# ─────────────────────────────────────────────────────────────────────────────
# /users/@me/settings
# ─────────────────────────────────────────────────────────────────────────────
class UserSettingsResponse(OrmModel):
    user_id: int
    theme: str
    app_icon: str
    sync_theme_across_devices: int
    apply_theme_to_profiles: int
    # Messages
    render_media_links: int
    render_media_uploads: int
    show_embeds: int
    show_reactions: int
    spoiler_reveal_mode: str
    threads_split_view: int
    show_user_avatars: int
    # Chat Box
    composer_preview_syntax: int
    emoticons_to_emoji: int
    stickers_in_autocomplete: int
    show_send_button: int
    # Search
    dm_search_scope: str
    # Streamer Mode
    streamer_mode_enabled: int
    sm_hide_personal_info: int
    sm_hide_invite_links: int
    sm_disable_sounds: int
    sm_disable_notifications: int
    # Accessibility
    underline_links: int
    display_name_styles: int
    ui_density: str
    chat_display: str
    message_group_spacing: int
    chat_font_size: int
    saturation: int
    saturation_custom_colours: int
    high_contrast: int
    role_colours: str
    onoff_indicators: int
    reduced_motion: int
    sync_reduced_motion: int
    play_gifs: int
    play_animated_emojis: int
    sticker_animations: str
    tts_rate: int
    show_image_descriptions: int
    legacy_chat_input: int
    # Notifications
    desktop_notifications: int
    unread_red_badge: int
    # Free-form client preferences (JSON namespace) — stored as TEXT in SQLite.
    preferences: Dict[str, Any] = Field(
        default_factory=dict,
        description=(
            "Free-form JSON namespace for client preferences (e.g. Content & Social toggles). "
            "Persisted as a TEXT column and round-tripped as an object."
        ),
        examples=[{"content_social": {"dm_spam_filter": "filter-non-friends"}}],
    )

    @field_validator("preferences", mode="before")
    @classmethod
    def _decode_preferences(cls, v: Any) -> Dict[str, Any]:
        """Decode the TEXT column into a dict; tolerate NULL / empty / invalid JSON."""
        if v is None or v == "":
            return {}
        if isinstance(v, dict):
            return v
        if isinstance(v, str):
            try:
                decoded = json.loads(v)
            except (json.JSONDecodeError, TypeError):
                return {}
            return decoded if isinstance(decoded, dict) else {}
        return {}


class UserSettingsPatch(BaseModel):
    theme: Optional[str] = Field(default=None, pattern=r"^(dark|light|ash|onyx|system)$")
    app_icon: Optional[str] = None
    sync_theme_across_devices: Optional[bool] = None
    apply_theme_to_profiles: Optional[bool] = None
    # Messages
    render_media_links: Optional[bool] = None
    render_media_uploads: Optional[bool] = None
    show_embeds: Optional[bool] = None
    show_reactions: Optional[bool] = None
    spoiler_reveal_mode: Optional[str] = Field(
        default=None, pattern=r"^(on_click|always|moderated_servers)$"
    )
    threads_split_view: Optional[bool] = None
    show_user_avatars: Optional[bool] = None
    # Chat Box
    composer_preview_syntax: Optional[bool] = None
    emoticons_to_emoji: Optional[bool] = None
    stickers_in_autocomplete: Optional[bool] = None
    show_send_button: Optional[bool] = None
    # Search
    dm_search_scope: Optional[str] = Field(default=None, pattern=r"^(current|all)$")
    # Streamer Mode
    streamer_mode_enabled: Optional[bool] = None
    sm_hide_personal_info: Optional[bool] = None
    sm_hide_invite_links: Optional[bool] = None
    sm_disable_sounds: Optional[bool] = None
    sm_disable_notifications: Optional[bool] = None
    # Accessibility
    underline_links: Optional[bool] = None
    display_name_styles: Optional[bool] = None
    ui_density: Optional[str] = Field(default=None, pattern=r"^(compact|default|spacious)$")
    chat_display: Optional[str] = Field(default=None, pattern=r"^(default|compact)$")
    message_group_spacing: Optional[int] = Field(default=None, ge=0, le=24)
    chat_font_size: Optional[int] = Field(default=None, ge=12, le=24)
    saturation: Optional[int] = Field(default=None, ge=0, le=100)
    saturation_custom_colours: Optional[bool] = None
    high_contrast: Optional[bool] = None
    role_colours: Optional[str] = Field(default=None, pattern=r"^(names|everywhere|nowhere)$")
    onoff_indicators: Optional[bool] = None
    reduced_motion: Optional[bool] = None
    sync_reduced_motion: Optional[bool] = None
    play_gifs: Optional[bool] = None
    play_animated_emojis: Optional[bool] = None
    sticker_animations: Optional[str] = Field(default=None, pattern=r"^(always|interaction|never)$")
    tts_rate: Optional[int] = Field(default=None, ge=0, le=10)
    show_image_descriptions: Optional[bool] = None
    legacy_chat_input: Optional[bool] = None
    # Notifications
    desktop_notifications: Optional[bool] = None
    unread_red_badge: Optional[bool] = None
    # Free-form client preferences. Sending this REPLACES the stored object.
    preferences: Optional[Dict[str, Any]] = Field(
        default=None,
        description=(
            "Free-form JSON namespace for client preferences. When supplied, the entire object "
            "REPLACES the previously stored preferences — clients should read-modify-write."
        ),
        examples=[{"content_social": {"dm_spam_filter": "filter-non-friends"}}],
    )


user_settings_router = APIRouter(tags=["UserSettings"])


@user_settings_router.get(
    "/users/@me/settings",
    response_model=UserSettingsResponse,
    summary="Get current-user settings",
    response_description="Settings row for the signed-in user.",
    responses={200: {"description": "OK."}},
)
def get_my_settings(db: Session = DbSession) -> UserSettingsResponse:
    row = db.get(UserSettings, settings.current_user_id)
    if row is None:
        row = UserSettings(user_id=settings.current_user_id)
        db.add(row)
        db.commit()
        db.refresh(row)
    return UserSettingsResponse.model_validate(row)


@user_settings_router.patch(
    "/users/@me/settings",
    response_model=UserSettingsResponse,
    summary="Patch current-user settings",
    response_description="The updated settings row.",
    responses={200: {"description": "OK."}},
)
def patch_my_settings(
    payload: UserSettingsPatch, db: Session = DbSession
) -> UserSettingsResponse:
    row = db.get(UserSettings, settings.current_user_id)
    if row is None:
        row = UserSettings(user_id=settings.current_user_id)
        db.add(row)
    for field, value in payload.model_dump(exclude_unset=True).items():
        if field == "preferences":
            # Replace the stored TEXT blob with the JSON-encoded incoming dict.
            row.preferences = json.dumps(value or {})
        elif isinstance(value, bool):
            setattr(row, field, int(value))
        else:
            setattr(row, field, value)
    db.commit()
    db.refresh(row)
    return UserSettingsResponse.model_validate(row)


# ─────────────────────────────────────────────────────────────────────────────
# Generic compact CRUD helper for catalog-style domains
# ─────────────────────────────────────────────────────────────────────────────


catalog_router = APIRouter(tags=["Nitro"])


class NitroTierResponse(OrmModel):
    tier_key: str
    file_upload_limit_mb: int
    message_char_limit: int
    animated_emoji_external: int
    custom_emoji_external: int
    banner_allowed: int
    boost_slots: int


@catalog_router.get(
    "/nitro/tiers",
    response_model=List[NitroTierResponse],
    summary="List Nitro tier catalog",
    description="Static 3-tier catalog (none / basic / full) seeded by migration 0002.",
    response_description="Array of tier objects.",
    responses={200: {"description": "OK."}},
)
def list_nitro_tiers(db: Session = DbSession) -> List[NitroTierResponse]:
    rows = db.execute(select(NitroTier)).scalars().all()
    return [NitroTierResponse.model_validate(t) for t in rows]


class BoostLevelResponse(OrmModel):
    level: int
    boosts_required: int
    emoji_slots: int
    sticker_slots: int
    soundboard_slots: int
    audio_bitrate_kbps: int
    upload_limit_mb: int
    stream_quality: str
    banner_static: int
    banner_animated: int
    custom_role_icons: int
    vanity_url_allowed: int
    animated_server_icon: int
    custom_invite_background: int


boosts_router = APIRouter(tags=["Boosts"])


@boosts_router.get(
    "/boost-levels",
    response_model=List[BoostLevelResponse],
    summary="List the 4 server boost levels with their perks",
    response_description="Array of boost-level rows.",
    responses={200: {"description": "OK."}},
)
def list_boost_levels(db: Session = DbSession) -> List[BoostLevelResponse]:
    rows = db.execute(select(ServerBoostLevel).order_by(ServerBoostLevel.level)).scalars().all()
    return [BoostLevelResponse.model_validate(r) for r in rows]


# ─────────────────────────────────────────────────────────────────────────────
# Notifications
# ─────────────────────────────────────────────────────────────────────────────


class NotificationTargetResponse(OrmModel):
    """Resolved navigation + display context for a notification row.

    Lets the inbox render a Discord-faithful row (actor name + avatar / server
    icon) and jump to the related entity on click — all resolved server-side in
    a batched pass, so the frontend never has to chain ``related_type`` /
    ``related_id`` into follow-up requests.
    """

    route: Optional[str] = Field(
        default=None,
        description=(
            "Frontend path to navigate to on click — e.g. "
            "`/channels/{server}/{channel}/{message}` for a mention/reply, "
            "`/channels/@me` for a friend request, `/channels/{server}` for a "
            "server notification. `null` when the related entity is gone "
            "(deleted message, left server) — the row renders but is non-clickable."
        ),
        examples=["/channels/1/7/42", "/channels/@me", None],
    )
    actor_name: Optional[str] = Field(
        default=None,
        description="Display name of the related user (mention/reply author, friend requester) or server name.",
        examples=["Kartik", "ASRA AI Labs", None],
    )
    actor_avatar_url: Optional[str] = Field(
        default=None,
        description="Avatar URL of the related user. `null` → default avatar.",
        examples=["/uploads/avatars/4.png", None],
    )
    icon_url: Optional[str] = Field(
        default=None,
        description="Server icon URL for a server-scoped notification (boost, invite). `null` → acronym fallback.",
        examples=["/uploads/icons/1.png", None],
    )


class NotificationResponse(OrmModel):
    notification_id: int
    user_id: int
    type: str
    related_type: Optional[str] = None
    related_id: Optional[int] = None
    preview_text: Optional[str] = None
    is_read: int
    created_at: datetime
    target: Optional[NotificationTargetResponse] = Field(
        default=None,
        description=(
            "Resolved navigation + display context (batched server-side). `null` "
            "when the notification has no related entity (e.g. a `system` notice)."
        ),
    )


class UnreadCountResponse(OrmModel):
    """Count of the current user's unread notifications — drives the bell badge."""

    unread_count: int = Field(
        ...,
        ge=0,
        description="Number of notifications with `is_read = 0` for the current user.",
        examples=[0, 3],
    )


notifications_router = APIRouter(tags=["Notifications"])


@notifications_router.get(
    "/users/@me/notifications",
    response_model=List[NotificationResponse],
    summary="List notifications for the current user",
    description=(
        "Returns the most recent notifications, newest first, each enriched with "
        "a resolved `target` (navigation route + actor/server display context). "
        "Matches Discord's ``GET /users/@me/mentions`` shape: ``limit`` 1–100, "
        "default 25.\n\n"
        "**Side Effects:** None (read-only). Target resolution is batched — a "
        "fixed number of queries regardless of row count."
    ),
    response_description="Array of enriched notification rows, newest first.",
    responses={200: {"description": "OK."}},
)
def list_notifications(
    db: Session = DbSession,
    limit: int = Query(
        default=25,
        ge=1,
        le=100,
        description="Max notifications to return (1–100). Newest first.",
    ),
) -> List[NotificationResponse]:
    rows = notification_service.list_for_user(db, settings.current_user_id, limit)
    targets = notification_service.resolve_targets(db, rows)
    out: List[NotificationResponse] = []
    for n in rows:
        resp = NotificationResponse.model_validate(n)
        t = targets.get(n.notification_id)
        if t is not None:
            resp.target = NotificationTargetResponse(
                route=t.route,
                actor_name=t.actor_name,
                actor_avatar_url=t.actor_avatar_url,
                icon_url=t.icon_url,
            )
        out.append(resp)
    return out


@notifications_router.get(
    "/users/@me/notifications/unread-count",
    response_model=UnreadCountResponse,
    summary="Count the current user's unread notifications",
    description=(
        "Returns the count of unread notifications (`is_read = 0`). Backs the red "
        "badge on the inbox bell.\n\n**Side Effects:** None (read-only)."
    ),
    response_description="The unread-notification count.",
    responses={200: {"description": "OK."}},
)
def get_unread_count(db: Session = DbSession) -> UnreadCountResponse:
    return UnreadCountResponse(
        unread_count=notification_service.unread_count(db, settings.current_user_id)
    )


@notifications_router.post(
    "/users/@me/notifications/{notification_id}/read",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Mark a notification as read",
    responses={
        204: {"description": "OK."},
        404: {"model": ErrorResponse, "description": "Notification not found."},
    },
)
def mark_notification_read(notification_id: int, db: Session = DbSession) -> None:
    notif = db.get(Notification, notification_id)
    if notif is None or notif.user_id != settings.current_user_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found."
        )
    notif.is_read = 1
    db.commit()


@notifications_router.post(
    "/users/@me/notifications/read-all",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Mark all notifications as read",
    description=(
        "Marks every unread notification read for the current user in one pass "
        "— Discord's \"Mark as Read\" on the inbox. Idempotent (204 even when "
        "nothing was unread)."
    ),
    responses={204: {"description": "OK."}},
)
def mark_all_notifications_read(db: Session = DbSession) -> None:
    notification_service.mark_all_read(db, settings.current_user_id)
    db.commit()


# ─────────────────────────────────────────────────────────────────────────────
# Audit log (read-only)
# ─────────────────────────────────────────────────────────────────────────────


class AuditLogResponse(OrmModel):
    log_id: int
    server_id: Optional[int] = None
    actor_id: int
    target_type: str
    target_id: Optional[int] = None
    action_type: str
    reason: Optional[str] = None
    changes: Optional[str] = Field(
        default=None,
        description="JSON array of `{key, old_value?, new_value?}` change descriptors (Discord shape), or null.",
    )
    created_at: datetime


audit_router = APIRouter(tags=["AuditLogs"])


@audit_router.get(
    "/guilds/{guild_id}/audit-logs",
    response_model=List[AuditLogResponse],
    summary="List audit-log entries for a guild",
    description=(
        "Newest first. Matches Discord's spec: ``limit`` 1–100, default 50."
    ),
    response_description="Array of audit-log rows.",
    responses={200: {"description": "OK."}},
)
def list_audit_logs(
    guild_id: int,
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("view_audit_log")),
    limit: int = Query(default=50, ge=1, le=100),
    user_id: Optional[int] = Query(
        default=None,
        description="Filter to entries targeting this member (Mod View's per-member Moderator Action Log).",
    ),
    action_types: Optional[str] = Query(
        default=None,
        description="Comma-separated `action_type` values to include (e.g. the moderator-action subset). Omit for all.",
    ),
) -> List[AuditLogResponse]:
    stmt = select(AuditLog).where(AuditLog.server_id == guild_id)
    if user_id is not None:
        # Scope to member-targeted entries (the Mod View per-member log). The
        # `target_type == "member"` predicate also makes the existing composite
        # idx_audit_target(target_type, target_id) seekable instead of scanning.
        stmt = stmt.where(AuditLog.target_type == "member", AuditLog.target_id == user_id)
    if action_types:
        wanted = [a.strip() for a in action_types.split(",") if a.strip()]
        if wanted:
            stmt = stmt.where(AuditLog.action_type.in_(wanted))
    rows = (
        db.execute(stmt.order_by(AuditLog.created_at.desc()).limit(limit)).scalars().all()
    )
    return [AuditLogResponse.model_validate(r) for r in rows]


# ─────────────────────────────────────────────────────────────────────────────
# Invites
# ─────────────────────────────────────────────────────────────────────────────


class InviteCreate(BaseModel):
    """Body for `POST /guilds/{guild_id}/invites`.

    `code` is optional — when omitted the server generates a random 8-char
    base62 code (Discord-shaped, e.g. `mfAVvgtF`). `max_age_secs` of `0` (or
    omitted) means the invite never expires (`expires_at` stays null → "∞").
    """

    code: Optional[str] = Field(
        default=None,
        min_length=2,
        max_length=32,
        pattern=r"^[A-Za-z0-9-]+$",
        description=(
            "Optional custom invite code. Omit to auto-generate a random "
            "8-char base62 code."
        ),
        examples=["mfAVvgtF"],
    )
    channel_id: int = Field(
        ...,
        ge=1,
        description="Target channel the invite drops recipients into.",
        examples=[2],
    )
    max_uses: Optional[int] = Field(
        default=None,
        ge=0,
        description="Max times the invite can be used. `0`/null means unlimited.",
        examples=[0, 10],
    )
    max_age_secs: Optional[int] = Field(
        default=None,
        ge=0,
        description=(
            "Seconds until the invite expires. `0`/null means it never expires. "
            "Standard Discord values: 1800, 3600, 21600, 43200, 86400, 604800."
        ),
        examples=[604800],
    )
    temporary: bool = Field(
        default=False,
        description="Whether the invite only grants temporary membership.",
        examples=[False],
    )


_INVITE_CODE_ALPHABET = string.ascii_letters + string.digits


def _generate_invite_code(db: Session, length: int = 8) -> str:
    """Generate a random base62 invite code, retrying on the rare collision."""
    for _ in range(10):
        code = "".join(secrets.choice(_INVITE_CODE_ALPHABET) for _ in range(length))
        exists = db.execute(
            select(Invite.invite_id).where(Invite.code == code)
        ).scalar_one_or_none()
        if exists is None:
            return code
    # Astronomically unlikely; widen the space rather than fail.
    return "".join(secrets.choice(_INVITE_CODE_ALPHABET) for _ in range(length + 4))


class InviteResponse(OrmModel):
    invite_id: int
    code: str
    server_id: int
    channel_id: int
    inviter_id: Optional[int] = None
    uses: int
    max_uses: Optional[int] = None
    max_age_secs: Optional[int] = None
    temporary: int
    expires_at: Optional[datetime] = None
    created_at: datetime


invites_router = APIRouter(tags=["Invites"])


@invites_router.post(
    "/guilds/{guild_id}/invites",
    response_model=InviteResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create an invite",
    description=(
        "**Business Context.** Creates a server invite for the given guild. The "
        "invite drops recipients into `channel_id`.\n\n"
        "**Side Effects.** When `code` is omitted the server generates a unique "
        "8-char base62 code. When `max_age_secs` is provided (and non-zero) the "
        "server computes the absolute `expires_at` so the UI can render a live "
        "countdown; `0`/omitted means the invite never expires.\n\n"
        "**Errors.** Returns **403** when the guild's invites are paused "
        "(`servers.invites_paused`), **404** when the guild does not exist, and "
        "**422** on an invalid body (bad code pattern or negative bounds)."
    ),
    response_description="The newly-created invite.",
    responses={
        201: {"description": "Invite created."},
        403: {"description": "Invites are paused for this server.", "model": ErrorResponse},
        404: {"description": "Guild not found.", "model": ErrorResponse},
        422: {"description": "Invalid body.", "model": ErrorResponse},
    },
)
def create_invite(
    guild_id: int,
    payload: InviteCreate,
    db: Session = DbSession,
    server: Server = Depends(require_guild_permission("create_invite")),
) -> InviteResponse:
    # `server` is the guild already loaded (and 404-guarded) by the dependency.
    if server.invites_paused:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invites are paused for this server.",
        )
    code = payload.code or _generate_invite_code(db)
    # Compute the absolute expiry now so the UI can render a live countdown.
    expires_at: Optional[datetime] = None
    if payload.max_age_secs:
        expires_at = datetime.utcnow() + timedelta(seconds=payload.max_age_secs)
    invite = Invite(
        code=code,
        server_id=guild_id,
        channel_id=payload.channel_id,
        inviter_id=settings.current_user_id,
        max_uses=payload.max_uses,
        max_age_secs=payload.max_age_secs,
        temporary=int(payload.temporary),
        expires_at=expires_at,
    )
    db.add(invite)
    db.commit()
    db.refresh(invite)
    return InviteResponse.model_validate(invite)


@invites_router.get(
    "/invites/{code}",
    response_model=InviteResponse,
    summary="Resolve an invite by code",
    description=(
        "**Business Context.** Public invite resolution — the landing page reads "
        "this to preview the guild/channel an invite points at before joining.\n\n"
        "**Errors.** Returns **403** when the target guild's invites are paused "
        "(resolution is blocked while paused), and **404** when no invite with "
        "that code exists."
    ),
    response_description="The resolved invite.",
    responses={
        200: {"description": "OK."},
        403: {"description": "Invites are paused for this server.", "model": ErrorResponse},
        404: {"description": "Invite not found.", "model": ErrorResponse},
    },
)
def get_invite(code: str, db: Session = DbSession) -> InviteResponse:
    invite = db.execute(select(Invite).where(Invite.code == code)).scalar_one_or_none()
    if invite is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Invite not found."
        )
    server = db.get(Server, invite.server_id)
    if server is not None and server.invites_paused:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invites are paused for this server.",
        )
    return InviteResponse.model_validate(invite)


@invites_router.delete(
    "/invites/{code}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Delete an invite",
    description=(
        "**Business Context.** Revokes an invite link (the `×` in the Server "
        "Settings → Invites table).\n\n"
        "**Side Effects.** Idempotent — returns **204** whether the code existed "
        "or not, so a double-revoke from a stale UI never errors."
    ),
    response_description="Invite revoked (no content).",
    responses={
        204: {"description": "Invite revoked (also returned when the code does not exist)."},
    },
)
def delete_invite(code: str, db: Session = DbSession) -> None:
    invite = db.execute(select(Invite).where(Invite.code == code)).scalar_one_or_none()
    if invite is None:
        return
    db.delete(invite)
    db.commit()


class ChannelInviteRow(OrmModel):
    """Invite row enriched with the inviter's display name for the channel-settings list."""

    invite_id: int
    code: str
    server_id: int
    channel_id: int
    inviter_id: Optional[int] = None
    inviter_name: Optional[str] = None
    inviter_avatar_url: Optional[str] = None
    uses: int
    max_uses: Optional[int] = None
    max_age_secs: Optional[int] = None
    temporary: int
    expires_at: Optional[datetime] = None
    created_at: datetime


@invites_router.get(
    "/channels/{channel_id}/invites",
    response_model=List[ChannelInviteRow],
    summary="List a channel's invites",
    description=(
        "Returns every invite scoped to the given channel, newest first, with the "
        "inviter's display name and avatar already joined so the settings UI can "
        "render the table without an N+1."
    ),
    responses={200: {"description": "OK."}},
)
def list_channel_invites(
    channel_id: int, db: Session = DbSession
) -> List[ChannelInviteRow]:
    from app.models.users import User

    rows = db.execute(
        select(Invite, User)
        .outerjoin(User, User.user_id == Invite.inviter_id)
        .where(Invite.channel_id == channel_id)
        .order_by(Invite.created_at.desc(), Invite.invite_id.desc())
    ).all()
    out: List[ChannelInviteRow] = []
    for invite, user in rows:
        out.append(
            ChannelInviteRow(
                invite_id=invite.invite_id,
                code=invite.code,
                server_id=invite.server_id,
                channel_id=invite.channel_id,
                inviter_id=invite.inviter_id,
                inviter_name=(user.display_name or user.username) if user else None,
                inviter_avatar_url=user.avatar_url if user else None,
                uses=invite.uses,
                max_uses=invite.max_uses,
                max_age_secs=invite.max_age_secs,
                temporary=invite.temporary,
                expires_at=invite.expires_at,
                created_at=invite.created_at,
            )
        )
    return out


class GuildInviteRow(ChannelInviteRow):
    """A guild invite enriched with inviter + target-channel name.

    Extends ``ChannelInviteRow`` with ``channel_name`` so the server-settings
    Invites table can render the "#general" subtext under each inviter without
    a follow-up request.
    """

    channel_name: Optional[str] = Field(
        default=None,
        description="Name of the channel the invite targets (e.g. `general`).",
        examples=["general"],
    )


@invites_router.get(
    "/guilds/{guild_id}/invites",
    response_model=List[GuildInviteRow],
    summary="List a guild's invites",
    description=(
        "Returns every invite for the guild, newest-first, with the inviter's "
        "display name + avatar and the target channel's name already joined so "
        "the server-settings Invites panel renders without an N+1."
    ),
    responses={200: {"description": "OK."}},
)
def list_guild_invites(
    guild_id: int, db: Session = DbSession
) -> List[GuildInviteRow]:
    rows = db.execute(
        select(Invite, User, Channel)
        .outerjoin(User, User.user_id == Invite.inviter_id)
        .outerjoin(Channel, Channel.channel_id == Invite.channel_id)
        .where(Invite.server_id == guild_id)
        .order_by(Invite.created_at.desc(), Invite.invite_id.desc())
    ).all()
    out: List[GuildInviteRow] = []
    for invite, user, channel in rows:
        out.append(
            GuildInviteRow(
                invite_id=invite.invite_id,
                code=invite.code,
                server_id=invite.server_id,
                channel_id=invite.channel_id,
                inviter_id=invite.inviter_id,
                inviter_name=(user.display_name or user.username) if user else None,
                inviter_avatar_url=user.avatar_url if user else None,
                channel_name=channel.name if channel else None,
                uses=invite.uses,
                max_uses=invite.max_uses,
                max_age_secs=invite.max_age_secs,
                temporary=invite.temporary,
                expires_at=invite.expires_at,
                created_at=invite.created_at,
            )
        )
    return out


class PauseInvitesRequest(BaseModel):
    """Body for `PATCH /guilds/{guild_id}/invites/pause`."""

    paused: bool = Field(
        ...,
        description="`true` suspends all invites server-wide; `false` resumes them.",
        examples=[True],
    )


class PauseInvitesResponse(BaseModel):
    """Echoes the resulting server-wide pause state."""

    invites_paused: bool = Field(
        ...,
        description="The guild's pause state after the update.",
        examples=[True],
    )


@invites_router.patch(
    "/guilds/{guild_id}/invites/pause",
    response_model=PauseInvitesResponse,
    summary="Pause or resume a guild's invites server-wide",
    description=(
        "Toggles the guild's server-wide **Pause Invites** flag. While paused, "
        "invite creation is rejected with 403 and invite resolution is blocked. "
        "Mirrors Discord's INVITES_DISABLED guild feature."
    ),
    responses={
        200: {"description": "Updated."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
    },
)
def pause_guild_invites(
    guild_id: int,
    payload: PauseInvitesRequest,
    db: Session = DbSession,
    server: Server = Depends(require_guild_permission("manage_server")),
) -> PauseInvitesResponse:
    # `server` is the guild already loaded (and 404-guarded) by the dependency.
    server.invites_paused = int(payload.paused)
    db.commit()
    return PauseInvitesResponse(invites_paused=bool(server.invites_paused))


# ─────────────────────────────────────────────────────────────────────────────
# Moderation: bans, timeouts, reports
# ─────────────────────────────────────────────────────────────────────────────


class BanCreate(BaseModel):
    """Body for `PUT /guilds/{guild_id}/bans` — bans the target user from the guild."""

    user_id: int = Field(
        ...,
        ge=1,
        description="ID of the user to ban from this guild.",
        examples=[5],
    )
    reason: Optional[str] = Field(
        default=None,
        max_length=512,
        description=(
            "Free-form moderator note explaining why the user was banned. "
            "Surfaced in the Bans list and ban detail dialog. Max 512 chars."
        ),
        examples=["Hate speech in #game-chat.", "Spam / advertising."],
    )
    delete_message_seconds: int = Field(
        default=0,
        ge=0,
        le=604800,
        description=(
            "When > 0, messages from the banned user posted in the last "
            "`delete_message_seconds` seconds are deleted alongside the ban. "
            "Range matches Discord's spec: 0–604800 (7 days)."
        ),
        examples=[0, 3600, 86400],
    )


class BannedUserSummary(OrmModel):
    """Minimal user fields embedded in `BanResponse.user` so the Bans list can
    render avatar + username + display name without a follow-up `/users/{id}` fetch."""

    user_id: int = Field(..., description="Banned user's id.", examples=[5])
    username: str = Field(
        ...,
        description="Banned user's unique handle (shown under the display name in the Bans list).",
        examples=[".___kk___."],
    )
    display_name: Optional[str] = Field(
        default=None,
        description="Optional friendly name; falls back to `username` when null.",
        examples=["kartikayy"],
    )
    avatar_url: Optional[str] = Field(
        default=None,
        description="Avatar image path served from `/uploads/avatars/…`; null when the user has no upload.",
        examples=["/uploads/avatars/5.webp"],
    )


class BanResponse(OrmModel):
    """A single ban row returned by the bans endpoints. The `user` field is
    denormalised on read so the UI can avoid an N+1 fetch per row."""

    ban_id: int = Field(..., description="Ban primary key.", examples=[1])
    server_id: int = Field(..., description="ID of the guild this ban applies to.", examples=[1])
    user_id: int = Field(..., description="Banned user's id.", examples=[5])
    banned_by: int = Field(
        ...,
        description="ID of the moderator who issued the ban (always the current user in this single-user instance).",
        examples=[1],
    )
    reason: Optional[str] = Field(
        default=None,
        description="Moderator note; null when no reason was supplied.",
        examples=["Hate speech in #game-chat."],
    )
    delete_message_seconds: int = Field(
        default=0,
        description="Window of recent messages deleted at ban time (0 = none).",
        examples=[0, 86400],
    )
    banned_at: datetime = Field(
        ...,
        description="UTC timestamp the ban was issued. UI converts to the user's local timezone.",
        examples=["2026-05-24T12:00:00"],
    )
    expires_at: Optional[datetime] = Field(
        default=None,
        description="UTC expiry for temporary bans; null for permanent bans.",
    )
    user: BannedUserSummary = Field(
        ...,
        description="Embedded summary of the banned user (avatar + handles).",
    )


moderation_router = APIRouter(tags=["Moderation"])


def _build_ban_response(ban: Ban, user: User) -> BanResponse:
    """Compose a `BanResponse` with the embedded `BannedUserSummary` from a Ban
    row and its target User row."""
    return BanResponse(
        ban_id=ban.ban_id,
        server_id=ban.server_id,
        user_id=ban.user_id,
        banned_by=ban.banned_by,
        reason=ban.reason,
        delete_message_seconds=ban.delete_message_seconds,
        banned_at=ban.banned_at,
        expires_at=ban.expires_at,
        user=BannedUserSummary(
            user_id=user.user_id,
            username=user.username,
            display_name=user.display_name,
            avatar_url=user.avatar_url,
        ),
    )


@moderation_router.put(
    "/guilds/{guild_id}/bans",
    response_model=BanResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Ban a user from the guild",
    description=(
        "Bans the target user from the guild. The acting moderator is always "
        "the current user — this single-user instance has no auth flow.\n\n"
        "**Side effects:** writes a row to `bans`. The `delete_message_seconds` "
        "value is recorded on the ban row for parity with Discord's payload but "
        "message purging and member-list removal are not performed by this "
        "endpoint."
    ),
    response_description="The newly-created ban row with the embedded banned-user summary.",
    responses={
        201: {"description": "Ban created."},
        404: {"description": "Guild or target user not found.", "model": ErrorResponse},
        409: {"description": "User is already banned from this guild.", "model": ErrorResponse},
    },
)
def create_ban(
    guild_id: int,
    payload: BanCreate,
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("ban_members")),
) -> BanResponse:
    if db.get(Server, guild_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Guild not found."
        )
    target = db.get(User, payload.user_id)
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="User not found."
        )
    existing = db.execute(
        select(Ban).where(Ban.server_id == guild_id, Ban.user_id == payload.user_id)
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User is already banned from this guild.",
        )
    ban = Ban(
        server_id=guild_id,
        user_id=payload.user_id,
        banned_by=settings.current_user_id,
        reason=payload.reason,
        delete_message_seconds=payload.delete_message_seconds,
    )
    db.add(ban)
    # Discord semantics: a ban also removes the member from the guild (and their
    # role assignments) — they no longer appear in the member list.
    member = db.execute(
        select(ServerMember).where(
            ServerMember.server_id == guild_id,
            ServerMember.user_id == payload.user_id,
        )
    ).scalar_one_or_none()
    if member is not None:
        db.delete(member)
    # Clear role assignments regardless of whether the member row still exists —
    # stale UserRole rows would otherwise leak back on rejoin / skew perm reads.
    db.execute(
        delete(UserRole).where(
            UserRole.server_id == guild_id,
            UserRole.user_id == payload.user_id,
        )
    )
    audit_service.record_member_action(
        db,
        guild_id=guild_id,
        actor_id=settings.current_user_id,
        target_user_id=payload.user_id,
        action_type="member_ban_add",
        reason=payload.reason,
    )
    db.commit()
    db.refresh(ban)
    return _build_ban_response(ban, target)


@moderation_router.get(
    "/guilds/{guild_id}/bans",
    response_model=List[BanResponse],
    summary="List bans for a guild",
    description=(
        "Returns ban rows for the guild, oldest-first (sorted by `ban_id`), "
        "each with the banned user's avatar / username / display name "
        "denormalised into `user`.\n\n"
        "**Filtering**\n"
        "- `query` — case-insensitive substring match against the banned user's "
        "  `username` or `display_name`. If `query` parses as an integer, it is "
        "  also tried as an exact `user_id` match (Discord's search supports both).\n"
        "**Pagination**\n"
        "- `limit` — page size, 1–1000 (default 1000).\n"
        "- `after` — cursor; returns rows with `ban_id > after`.\n"
    ),
    response_description="Array of ban objects (possibly empty).",
    responses={
        200: {"description": "OK."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
    },
)
def list_bans(
    guild_id: int,
    db: Session = DbSession,
    query: Optional[str] = Query(
        default=None,
        max_length=100,
        description=(
            "Optional case-insensitive substring filter on `username` / "
            "`display_name`, plus exact match on `user_id` when numeric."
        ),
    ),
    limit: int = Query(
        default=1000,
        ge=1,
        le=1000,
        description="Maximum number of rows to return (1–1000, default 1000).",
    ),
    after: int = Query(
        default=0,
        ge=0,
        description="Cursor: return only rows with `ban_id > after`.",
    ),
) -> List[BanResponse]:
    if db.get(Server, guild_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Guild not found."
        )
    stmt = (
        select(Ban, User)
        .join(User, User.user_id == Ban.user_id)
        .where(Ban.server_id == guild_id, Ban.ban_id > after)
        .order_by(Ban.ban_id)
        .limit(limit)
    )
    if query:
        # Escape LIKE wildcards so a literal `%` / `_` in the query isn't treated
        # as a pattern (and a trailing `\` can't dangle), then match with an
        # explicit escape char.
        escaped = query.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        needle = f"%{escaped.lower()}%"
        text_pred = User.username.ilike(needle, escape="\\") | User.display_name.ilike(
            needle, escape="\\"
        )
        try:
            id_pred = User.user_id == int(query)
            stmt = stmt.where(text_pred | id_pred)
        except ValueError:
            stmt = stmt.where(text_pred)
    rows = db.execute(stmt).all()
    return [_build_ban_response(ban, user) for ban, user in rows]


@moderation_router.get(
    "/guilds/{guild_id}/bans/{user_id}",
    response_model=BanResponse,
    summary="Get a single ban",
    description=(
        "Returns the ban row for `user_id` in the given guild, with the "
        "embedded banned-user summary. Used by the Ban detail dialog after a "
        "row is clicked, and by callers that want to confirm a ban exists "
        "before issuing `DELETE`."
    ),
    response_description="The matching ban row.",
    responses={
        200: {"description": "OK."},
        404: {"description": "No ban for that user in this guild.", "model": ErrorResponse},
    },
)
def get_ban(guild_id: int, user_id: int, db: Session = DbSession) -> BanResponse:
    row = db.execute(
        select(Ban, User)
        .join(User, User.user_id == Ban.user_id)
        .where(Ban.server_id == guild_id, Ban.user_id == user_id)
    ).one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Ban not found."
        )
    ban, user = row
    return _build_ban_response(ban, user)


@moderation_router.delete(
    "/guilds/{guild_id}/bans/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Revoke a ban",
    description=(
        "Removes the ban for `user_id` in the given guild. Idempotent — "
        "returns 204 whether or not a ban existed (matches Discord's behaviour)."
    ),
    responses={204: {"description": "Ban removed (or no ban existed)."}},
)
def revoke_ban(
    guild_id: int,
    user_id: int,
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("ban_members")),
) -> None:
    ban = db.execute(
        select(Ban).where(Ban.server_id == guild_id, Ban.user_id == user_id)
    ).scalar_one_or_none()
    if ban is None:
        return
    db.delete(ban)
    audit_service.record_member_action(
        db,
        guild_id=guild_id,
        actor_id=settings.current_user_id,
        target_user_id=user_id,
        action_type="member_ban_remove",
    )
    db.commit()


# ─────────────────────────────────────────────────────────────────────────────
# Voice state
# ─────────────────────────────────────────────────────────────────────────────


class VoiceStatePatch(BaseModel):
    channel_id: Optional[int] = None
    self_mute: Optional[bool] = None
    self_deaf: Optional[bool] = None
    self_video: Optional[bool] = None
    self_stream: Optional[bool] = None
    suppress: Optional[bool] = None
    request_to_speak: Optional[bool] = None


class VoiceStateResponse(OrmModel):
    user_id: int
    channel_id: Optional[int] = None
    server_id: Optional[int] = None
    is_deaf: int
    is_mute: int
    self_deaf: int
    self_mute: int
    self_video: int
    self_stream: int
    suppress: int


voice_router = APIRouter(tags=["Voice"])


@voice_router.patch(
    "/guilds/{guild_id}/voice-states/@me",
    response_model=VoiceStateResponse,
    summary="Patch the current user's voice state",
)
def patch_my_voice_state(
    guild_id: int, payload: VoiceStatePatch, db: Session = DbSession
) -> VoiceStateResponse:
    me = settings.current_user_id
    row = db.get(VoiceState, me)
    if row is None:
        row = VoiceState(user_id=me, server_id=guild_id)
        db.add(row)
    row.server_id = guild_id
    if payload.channel_id is not None:
        row.channel_id = payload.channel_id
    for field in ("self_mute", "self_deaf", "self_video", "self_stream", "suppress"):
        val = getattr(payload, field)
        if val is not None:
            setattr(row, field, int(val))
    if payload.request_to_speak is not None:
        row.request_to_speak_at = datetime.utcnow() if payload.request_to_speak else None
    row.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(row)
    return VoiceStateResponse.model_validate(row)


class GlobalVoicePrefPatch(BaseModel):
    """Voice prefs that apply outside a voice channel — the bottom user-panel
    toggles. Only `self_mute` + `self_deaf` here; everything else (channel_id,
    self_video, self_stream, suppress) requires a guild context and goes
    through the guild-scoped endpoint above."""

    self_mute: Optional[bool] = Field(
        default=None,
        description="True when the user has their microphone muted.",
        examples=[True, False],
    )
    self_deaf: Optional[bool] = Field(
        default=None,
        description=(
            "True when the user has their audio deafened. Deafening also mutes "
            "the mic on the wire; we still store both flags independently so the "
            "UI can reflect 'deaf-only' (mic on hardware but no audio out) too."
        ),
        examples=[True, False],
    )


@voice_router.get(
    "/users/@me/voice-state",
    response_model=VoiceStateResponse,
    summary="Get the current user's voice state (cross-guild)",
    description=(
        "Returns the signed-in user's persistent voice state — the same row "
        "the guild-scoped endpoints write to. Used by the bottom-of-sidebar "
        "user panel to render mic-muted / deafened toggles. Lazy-creates a "
        "row of defaults if none exists yet."
        "\n\n**Side Effects**: creates the row on first call if absent."
    ),
    response_description="Current voice state for the signed-in user.",
    responses={200: {"description": "OK."}},
)
def get_my_voice_state(db: Session = DbSession) -> VoiceStateResponse:
    me = settings.current_user_id
    row = db.get(VoiceState, me)
    if row is None:
        row = VoiceState(user_id=me)
        db.add(row)
        db.commit()
        db.refresh(row)
    return VoiceStateResponse.model_validate(row)


@voice_router.patch(
    "/users/@me/voice-state",
    response_model=VoiceStateResponse,
    summary="Patch the current user's voice state (cross-guild)",
    description=(
        "Toggle the mic-mute / deafen flags from the bottom user-panel without "
        "needing a guild context. Both flags are optional and merge-update "
        "semantics — omitted fields keep their current value."
        "\n\n**Side Effects**: creates the row on first call if absent. Does "
        "NOT touch `channel_id`, `server_id`, or session-only fields — those "
        "are guild-scoped via `PATCH /guilds/{id}/voice-states/@me`."
    ),
    response_description="The updated voice state row.",
    responses={
        200: {"description": "Updated."},
        422: {"description": "Invalid payload.", "model": ErrorResponse},
    },
)
def patch_my_voice_state_global(
    payload: GlobalVoicePrefPatch, db: Session = DbSession
) -> VoiceStateResponse:
    me = settings.current_user_id
    row = db.get(VoiceState, me)
    if row is None:
        row = VoiceState(user_id=me)
        db.add(row)
    if payload.self_mute is not None:
        row.self_mute = int(payload.self_mute)
    if payload.self_deaf is not None:
        row.self_deaf = int(payload.self_deaf)
    row.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(row)
    return VoiceStateResponse.model_validate(row)


# ─────────────────────────────────────────────────────────────────────────────
# Catalog endpoints (read-only)
# ─────────────────────────────────────────────────────────────────────────────


class StickerPackResponse(OrmModel):
    pack_id: int
    name: str
    description: Optional[str] = None
    banner_url: Optional[str] = None


class ApplicationResponse(OrmModel):
    application_id: int
    name: str
    icon_url: Optional[str] = None
    description: Optional[str] = None
    is_verified: int


catalogs_router = APIRouter(tags=["Stickers"])


@catalogs_router.get(
    "/sticker-packs",
    response_model=List[StickerPackResponse],
    summary="List standard sticker packs",
)
def list_sticker_packs(db: Session = DbSession) -> List[StickerPackResponse]:
    rows = db.execute(select(StickerPack)).scalars().all()
    return [StickerPackResponse.model_validate(p) for p in rows]


apps_router = APIRouter(tags=["Applications"])


@apps_router.get(
    "/applications",
    response_model=List[ApplicationResponse],
    summary="List registered applications (read-only catalog)",
)
def list_applications(db: Session = DbSession) -> List[ApplicationResponse]:
    rows = db.execute(select(Application)).scalars().all()
    return [ApplicationResponse.model_validate(a) for a in rows]
