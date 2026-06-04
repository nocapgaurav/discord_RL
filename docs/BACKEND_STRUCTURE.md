# Backend Structure

```
backend/app/
├── main.py                # FastAPI factory + OPENAPI_TAGS
├── config.py              # Settings (current_user_id added here)
├── datetime_override.py   # frozen-clock for grader
├── db/
│   ├── base.py            # DeclarativeBase
│   └── session.py         # engine + SessionLocal + init_db()
├── api/
│   ├── deps.py            # get_db, DbSession, resolve_user_id, current_user_id
│   ├── router.py          # aggregate api_router (every router included here)
│   ├── health.py          # pre-existing
│   ├── users.py           # /users/{id|@me}
│   ├── guilds.py          # /guilds, /users/@me/guilds
│   ├── guild_members.py   # /guilds/{id}/members(/{uid})(/roles/{rid})
│   ├── guild_roles.py     # /guilds/{id}/roles + /guilds/{id}/permissions
│   ├── channels.py        # /channels/{id} + /guilds/{id}/channels
│   ├── channel_browse.py  # /guilds/{id}/browse-channels + /channels/{id}/opt-in + category follow
│   ├── notification_settings.py  # /channels/{id}/notification_settings GET+PUT
│   ├── messages.py        # /channels/{id}/messages (hydrated) + attachments upload + pins list
│   ├── _serialize.py      # batch message hydration (author/attachments/reactions/ref/poll/thread)
│   ├── reactions.py       # /channels/{id}/messages/{mid}/reactions/...
│   ├── uploads.py         # POST /uploads/images (multipart) → /api/media/<file>
│   ├── polls.py           # /channels/{id}/polls create + vote/unvote
│   ├── threads.py         # /channels/{id}/threads create + list
│   ├── forum.py           # /channels/{forum_id}/tags + /posts (CRUD)
│   ├── relationships.py   # /users/@me/relationships, /blocks, /ignores, /notes
│   ├── dm_channels.py     # /users/@me/channels (list/create/close DMs)
│   ├── quick_switcher.py  # /quick-switcher (⌘-K jump bar; thin over service)
│   ├── read_state.py      # /users/@me/read-state, ack, mark-unread, guild-ack
│   ├── inbox.py           # /users/@me/inbox/{unreads,mentions} + read/dismiss
│   │                      #   (TopBar Inbox popover; reuses serialize_messages)
│   └── tail.py            # compact CRUD for settings/audit/
│                          #   invites/bans/voice/nitro/boosts/notifications/
│                          #   stickers catalog/apps catalog
├── schemas/
│   ├── common.py          # ErrorResponse, OrmModel, PaginatedQuery
│   ├── users.py
│   ├── servers.py         # Guild + GuildMember schemas
│   ├── channels.py
│   ├── messages.py
│   ├── notification_settings.py   # ChannelNotificationSettingResponse + Update
│   └── rbac.py
├── models/
│   └── …26 modules + __init__ re-exporting every class
├── services/              # cross-cutting business logic
│   ├── quick_switcher_service.py  # jump-bar search/ranking across channels,
│   │                      #   DMs, guilds, users (backs quick_switcher.py)
│   ├── read_state_service.py  # channel_reads upsert/query: ack, mark-unread,
│   │                      #   guild-ack, batched unread_map (DM list + ack API)
│   ├── notification_service.py  # inbox: list/unread-count/mark-all + batched
│                          #   target resolution (route + actor/server context)
│   ├── audit_service.py   # records member moderator actions into audit_logs
│   │                      #   (role ±/kick/ban/timeout/nick/prune) → Mod View log
│   └── permission_service.py  # permission/role resolution: effective-bits compute,
│                          #   channel-overwrite precedence, batched member visibility
├── alembic/
│   ├── env.py             # pre-existing
│   └── versions/
│       ├── 2026_01_08_…   # dbchangelog (pre-existing)
│       ├── 2026_05_26_1000-0001_initial_schema.py
│       └── 2026_05_26_1001-0002_seed_lookups.py
└── seed_data/state.json   # pre-existing
```

## Conventions

- One model per file inside [`backend/app/models/`](../backend/app/models/).
- One schema module per domain inside [`backend/app/schemas/`](../backend/app/schemas/).
- One router per Discord-resource family inside [`backend/app/api/`](../backend/app/api/); the long tail of less-frequented endpoints is bundled into [`tail.py`](../backend/app/api/tail.py) to keep file count low while preserving Discord-shaped URLs. Resource families that grow beyond a tab's worth of endpoints get extracted to their own module (e.g. [`relationships.py`](../backend/app/api/relationships.py), [`dm_channels.py`](../backend/app/api/dm_channels.py)).
- `@me` resolves to ``settings.current_user_id`` via the shared `resolve_user_id` helper in [`deps.py`](../backend/app/api/deps.py).
- Runtime user uploads: [`uploads.py`](../backend/app/api/uploads.py) stores images under `settings.uploads_dir` (`backend/uploads/`, gitignored, a Docker `VOLUME`) and `main.py` mounts them read-only at `/api/media`. The upload endpoint returns a relative `/api/media/<file>` URL the client persists (e.g. a guild's `icon_url`).
- All ENUM-style columns are `TEXT` + `CHECK` (SQLite has no native ENUM); see [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md).
- The `text` SQLAlchemy free-text function is imported as `sa_text` in the two models that have a `text` column (`users.CustomStatus`, `polls.PollAnswer`).
