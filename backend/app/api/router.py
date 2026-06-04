"""Aggregate API router."""

from fastapi import APIRouter

from app.api import (
    category_permissions,
    channel_browse,
    channel_permissions,
    channels,
    dbchangelog,
    dm_channels,
    expressions,
    forum,
    grade,
    guild_folders,
    guild_members,
    guild_roles,
    guilds,
    health,
    inbox,
    messages,
    messages_search,
    notification_settings,
    polls,
    quick_switcher,
    reactions,
    read_state,
    relationships,
    schema,
    seed,
    sql,
    state,
    state_v2,
    tail,
    threads,
    uploads,
    users,
)

api_router = APIRouter()

# Pre-existing platform endpoints
api_router.include_router(health.router)
api_router.include_router(health.status_router)
api_router.include_router(state.router)
api_router.include_router(state_v2.router)
api_router.include_router(seed.router)
api_router.include_router(dbchangelog.router)
api_router.include_router(grade.router)
api_router.include_router(sql.router)
api_router.include_router(schema.router)

# Discord-clone endpoints (Discord REST shape under /api)
api_router.include_router(users.router)
api_router.include_router(uploads.router)
api_router.include_router(guilds.router)
api_router.include_router(guild_members.router)
api_router.include_router(guild_roles.router)
api_router.include_router(guild_roles.perms_router)
api_router.include_router(channels.router)
api_router.include_router(channel_browse.router)
api_router.include_router(channel_permissions.router)
api_router.include_router(category_permissions.router)
api_router.include_router(notification_settings.router)
# `messages_search` must register BEFORE `messages` so that
# `GET /channels/{channel_id}/messages/search` (static `search` segment)
# is matched before `GET /channels/{channel_id}/messages/{message_id}`
# (parameterized `message_id`). FastAPI resolves first-registered wins
# across routers, so reversing the order would have the parametrized
# route swallow the literal "search" segment as an int message_id
# and 422 every search request.
api_router.include_router(messages_search.router)
# `read_state` must register BEFORE `messages` for the same reason: its
# `DELETE /channels/{channel_id}/messages/ack` (static `ack` segment) would
# otherwise be swallowed by `messages`' `DELETE /channels/{channel_id}/messages/
# {message_id}` (parametrized) and 422 on "ack". The ack-up-to-message and
# guild-ack routes are unambiguous, but registering the whole router first keeps
# all read-state routes ahead of the parametrized message routes.
api_router.include_router(read_state.router)
api_router.include_router(messages.router)
api_router.include_router(reactions.router)
api_router.include_router(expressions.router)
api_router.include_router(polls.router)
api_router.include_router(threads.router)
api_router.include_router(forum.router)
api_router.include_router(tail.user_settings_router)
api_router.include_router(guild_folders.router)
api_router.include_router(relationships.relationships_router)
api_router.include_router(dm_channels.dm_channels_router)
api_router.include_router(quick_switcher.router)
api_router.include_router(inbox.router)
api_router.include_router(tail.catalog_router)
api_router.include_router(tail.boosts_router)
api_router.include_router(tail.notifications_router)
api_router.include_router(tail.audit_router)
api_router.include_router(tail.invites_router)
api_router.include_router(tail.moderation_router)
api_router.include_router(tail.voice_router)
api_router.include_router(tail.catalogs_router)
api_router.include_router(tail.apps_router)
