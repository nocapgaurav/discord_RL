"""Quick Switcher router — ``GET /api/quick-switcher``.

Backs Discord's "Find or start a conversation" / ⌘-K jump bar. See
``app.services.quick_switcher_service`` for the query + ranking logic.
"""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Query
from sqlalchemy.orm import Session

from app.api.deps import DbSession
from app.config import settings
from app.services import quick_switcher_service as svc

router = APIRouter(tags=["QuickSwitcher"])

_FILTERS = {"all", "text", "voice", "user", "guild"}


@router.get(
    "/quick-switcher",
    response_model=svc.QuickSwitcherResponse,
    summary="Search channels, DMs, servers, and users for the jump bar",
    description=(
        "Unified search powering the **Quick Switcher** (⌘/Ctrl-K, or the "
        "'Find or start a conversation' bar).\n\n"
        "**Default view** — when `q` is empty and `filter=all`, returns two "
        "recency-ordered sections instead of a flat list:\n"
        "- `previous_channels`: the caller's nav history (pass it via "
        "`recent_channel_ids`); falls back to the most recently-read channels.\n"
        "- `mentions`: channels with an unread @-mention.\n\n"
        "**Search view** — any non-empty `q`, or a non-`all` `filter`, returns a "
        "single ranked `results` list. `filter` maps the dialog's prefixes:\n"
        "- `text` → `#` (text / announcement / forum channels)\n"
        "- `voice` → `!` (voice / stage channels)\n"
        "- `user` → `@` (friends + mutual-server members → 1:1 DM; plus group DMs)\n"
        "- `guild` → `*` (servers you've joined)\n\n"
        "Matching is case-insensitive substring; leading emoji/punctuation is "
        "ignored when ranking. Results are scoped to what the single current "
        "user can navigate to."
    ),
    response_description="Default-view sections or a ranked results list.",
    responses={200: {"description": "OK."}},
)
def quick_switcher(
    db: Session = DbSession,
    q: str = Query(
        "",
        max_length=100,
        description="Search text, already stripped of any leading `@ # ! *` prefix. Empty → default view.",
        examples=["welcome", "kart", ""],
    ),
    filter: str = Query(
        "all",
        description=(
            "Result-type filter from the dialog prefix: `all` (default), `text` (#), "
            "`voice` (!), `user` (@), or `guild` (*). Unknown values fall back to `all`."
        ),
        examples=["all", "text", "user"],
    ),
    recent_channel_ids: Optional[str] = Query(
        None,
        description=(
            "Comma-separated channel ids from the client's nav history, most-recent "
            "first. Populates `previous_channels` in the default view. Omit to fall "
            "back to server-side recently-read channels."
        ),
        examples=["15,3,42", None],
    ),
    limit: int = Query(
        50,
        ge=1,
        le=100,
        description="Max rows per section / in the results list.",
        examples=[50],
    ),
) -> svc.QuickSwitcherResponse:
    filter_type = filter if filter in _FILTERS else "all"
    recent_ids: list[int] = []
    if recent_channel_ids:
        for part in recent_channel_ids.split(","):
            part = part.strip()
            if part.isdigit():
                recent_ids.append(int(part))
    return svc.search(
        db,
        settings.current_user_id,
        query=q,
        filter_type=filter_type,
        recent_channel_ids=recent_ids,
        limit=limit,
    )
