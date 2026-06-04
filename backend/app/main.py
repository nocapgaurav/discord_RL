"""FastAPI application factory and setup."""

from __future__ import annotations

import logging
import sys
import time
from pathlib import Path
from typing import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.datetime_override import apply_datetime_override

# Freeze datetime.utcnow() if current_date is configured in app.config.
apply_datetime_override(settings.current_date)

from app.api.router import api_router  # noqa: E402
from app.db.session import init_db  # noqa: E402
from app.middleware.basic_auth import basic_auth_middleware  # noqa: E402

# Configure logging to use uvicorn's logger
logger = logging.getLogger("uvicorn")

# Path to backend static files
BACKEND_ROOT = Path(__file__).parent.parent
STATIC_DIR = BACKEND_ROOT / "static"


OPENAPI_TAGS: list[dict[str, str]] = [
    {"name": "health", "description": "Service liveness and DB connectivity probes."},
    {"name": "Users", "description": "User profile, lookup, and `@me` endpoints."},
    {"name": "UserSettings", "description": "Per-user settings (appearance, streamer mode, notifications, privacy)."},
    {"name": "Relationships", "description": "Friend requests, friendships, blocks, ignores, and user notes."},
    {"name": "Connections", "description": "OAuth-style connected accounts on a user profile."},
    {"name": "Devices", "description": "Active session devices."},
    {"name": "Guilds", "description": "Servers (guilds) — create, fetch, modify, delete, plus preview/onboarding."},
    {"name": "GuildMembers", "description": "Membership operations within a guild (join, kick, role assignment, signals)."},
    {"name": "GuildChannels", "description": "Channel layout under a guild (positions, categories)."},
    {"name": "GuildCategories", "description": "Channel categories within a guild."},
    {"name": "GuildRoles", "description": "Role CRUD within a guild plus role-position reordering."},
    {"name": "GuildPermissions", "description": "Static permission catalog and effective-permission inspection."},
    {"name": "Channels", "description": "Per-channel operations (settings, ACL overwrites, follow, etc.)."},
    {"name": "ChannelNotificationSettings", "description": "Per-(user, channel) mute and notification-level overrides."},
    {"name": "Messages", "description": "Channel messages — list, create, edit, delete, bulk delete, forward, crosspost."},
    {"name": "MessageSearch", "description": "Guild-scoped message search (from / in / has / mentions / dates / pinned)."},
    {"name": "Reactions", "description": "Emoji reactions on messages."},
    {"name": "Pins", "description": "Pinned messages drawer."},
    {"name": "Typing", "description": "Typing indicators (no-op stub)."},
    {"name": "Threads", "description": "Thread channels under a parent text/announcement/forum channel."},
    {"name": "ThreadMembers", "description": "Thread membership."},
    {"name": "Forum", "description": "Forum posts (threads) and forum tag administration."},
    {"name": "Stage", "description": "Stage channel live instance state."},
    {"name": "Voice", "description": "Voice state, voice channel status, voice presence."},
    {"name": "Polls", "description": "Polls embedded in messages — voting, results, finalize."},
    {"name": "Emojis", "description": "Guild custom emojis."},
    {"name": "Stickers", "description": "Guild stickers and standard sticker packs."},
    {"name": "Soundboard", "description": "Guild soundboard sounds and the default sound bank."},
    {"name": "Invites", "description": "Server / channel invites by code."},
    {"name": "Vanity", "description": "Server vanity URL (boost-gated)."},
    {"name": "Templates", "description": "Server templates."},
    {"name": "Discovery", "description": "Server discovery / Explore."},
    {"name": "Welcome", "description": "Server welcome screen."},
    {"name": "Onboarding", "description": "Server onboarding prompts."},
    {"name": "ServerGuide", "description": "Server guide (new-member resources)."},
    {"name": "ScheduledEvents", "description": "Guild scheduled events + RSVPs."},
    {"name": "Moderation", "description": "Bans, IP bans, timeouts, reports."},
    {"name": "AutoMod", "description": "AutoMod rules / actions / exemptions."},
    {"name": "AuditLogs", "description": "Server audit log (45-day window)."},
    {"name": "Webhooks", "description": "Channel and application webhooks."},
    {"name": "Integrations", "description": "Server integrations / installed apps."},
    {"name": "Applications", "description": "App catalog (read-only)."},
    {"name": "Notifications", "description": "Notification inbox (mentions, friend requests, etc.)."},
    {"name": "Nitro", "description": "Nitro subscriptions, tier catalog, account credits."},
    {"name": "Payments", "description": "Payment methods + billing addresses."},
    {"name": "Invoices", "description": "Invoice history."},
    {"name": "Gifts", "description": "Gift inventory (pending / redeemed / expired)."},
    {"name": "Boosts", "description": "Server boosts — slot allocation, boost-level catalog."},
    {"name": "Reports", "description": "User-submitted reports."},
    {"name": "Uploads", "description": "Image uploads (server icons, etc.); stored files are served under `/api/media`."},
    {"name": "QuickSwitcher", "description": "Cross-surface jump-bar search (⌘-K) over channels, DMs, servers, and users."},
    {"name": "ReadState", "description": "Per-channel unread + mention-badge read-state (ack, mark-unread, mark-server-read)."},
]


def create_app() -> FastAPI:
    """Instantiate and configure the FastAPI application."""

    init_db()

    api_prefix = settings.api_prefix.rstrip("/")

    app = FastAPI(
        title=settings.project_name,
        version="0.1.0",
        description=(
            "Discord clone REST API. URLs mirror "
            "Discord's REST shape "
            "under the `/api` prefix; `@me` resolves to the single-user instance."
        ),
        openapi_url=f"{api_prefix}/openapi.json",
        openapi_tags=OPENAPI_TAGS,
        docs_url=None,  # Custom route below with local assets
        redoc_url=None,  # Custom route below with local assets
    )

    # Request logging middleware
    @app.middleware("http")
    async def log_requests(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        start_time = time.time()

        # Log incoming request
        print(f"INFO:\t{request.method} {request.url.path}", file=sys.stderr)
        sys.stderr.flush()

        # Process request
        response = await call_next(request)

        # Log response
        process_time = time.time() - start_time
        print(
            f"INFO:\t{request.method} {request.url.path} - "
            f"Status: {response.status_code} - "
            f"Time: {process_time:.3f}s",
            file=sys.stderr
        )
        sys.stderr.flush()

        return response

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allow_origins,
        allow_methods=["*"],
        allow_headers=["*"],
        allow_credentials=True,
    )

    app.middleware("http")(basic_auth_middleware)

    @app.get("/health", tags=["health"])
    async def health() -> dict[str, str]:
        return {"status": "ok"}

    @app.get(f"{api_prefix}/docs", include_in_schema=False)
    async def swagger_ui_html() -> HTMLResponse:
        """Serve Swagger UI with local assets (works offline)."""
        return HTMLResponse(
            f"""
<!DOCTYPE html>
<html>
<head>
    <title>{settings.project_name} - Swagger UI</title>
    <meta charset="utf-8"/>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="stylesheet" type="text/css" href="/static/swagger-ui/swagger-ui.css">
    <link rel="stylesheet" type="text/css" href="/static/fonts/fonts.css">
</head>
<body>
    <div id="swagger-ui"></div>
    <script src="/static/swagger-ui/swagger-ui-bundle.js"></script>
    <script>
        window.onload = function() {{
            SwaggerUIBundle({{
                url: "{api_prefix}/openapi.json",
                dom_id: '#swagger-ui',
                presets: [SwaggerUIBundle.presets.apis, SwaggerUIBundle.SwaggerUIStandalonePreset],
                layout: "BaseLayout"
            }});
        }};
    </script>
</body>
</html>
            """.strip()
        )

    @app.get(f"{api_prefix}/redoc", include_in_schema=False)
    async def redoc_html() -> HTMLResponse:
        """Serve ReDoc with local assets (works offline)."""
        return HTMLResponse(
            f"""
<!DOCTYPE html>
<html>
<head>
    <title>{settings.project_name} - ReDoc</title>
    <meta charset="utf-8"/>
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="stylesheet" type="text/css" href="/static/fonts/fonts.css">
    <style>body {{ margin: 0; padding: 0; }}</style>
</head>
<body>
    <redoc spec-url="{api_prefix}/openapi.json"></redoc>
    <script src="/static/redoc/redoc.standalone.js"></script>
</body>
</html>
            """.strip()
        )

    app.include_router(api_router, prefix=settings.api_prefix)

    # Mount static files for API docs (Swagger UI, ReDoc, fonts) - works offline
    if STATIC_DIR.exists():
        app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

    # Serve runtime user uploads (server icons, attachments, etc.) under /api/media
    # so the frontend's `/api` rewrite proxies them (no CDN). Created on startup
    # so the mount always resolves; files are written by /api/uploads endpoints.
    settings.uploads_dir.mkdir(parents=True, exist_ok=True)
    app.mount(
        f"{settings.api_prefix}/media",
        StaticFiles(directory=str(settings.uploads_dir)),
        name="media",
    )

    return app


app = create_app()
