"""Relationships router — friends, blocks, ignores, private notes.

Discord-shaped REST endpoints rooted under ``/users/@me/relationships``,
``/users/@me/blocks``, ``/users/@me/ignores``, and ``/users/@me/notes``.

Extracted from ``app.api.tail`` to keep that module under the 1000-line
refactor trigger. Re-exported via the same ``relationships_router``
identifier so ``app.api.router`` keeps wiring it the same way it always
has.
"""

from __future__ import annotations

from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, HTTPException, Path, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import DbSession
from app.config import settings
from app.models.servers import Server, ServerMember
from app.models.social import Block, Friend, IgnoredUser, UserNote
from app.models.users import User
from app.schemas.common import ErrorResponse, OrmModel


class FriendResponse(OrmModel):
    """One row from the `friends` table, oriented neutrally between two users.

    Stored with `user_id1 < user_id2` so each ordered pair has at most one
    row. `action_user_id` records who took the most recent action on the row
    (sent the request, or accepted it) — the client uses it to decide whether
    a `pending` row reads as "incoming" or "sent" for the current user.
    """

    user_id1: int = Field(
        ...,
        ge=1,
        description=(
            "Lower of the two friendship endpoints. Stored sorted so each "
            "unordered pair has exactly one canonical row."
        ),
        examples=[1],
    )
    user_id2: int = Field(
        ...,
        ge=1,
        description="Higher of the two friendship endpoints.",
        examples=[10],
    )
    status: str = Field(
        ...,
        min_length=1,
        max_length=16,
        description=(
            "Lifecycle state: `pending` while the request is outstanding, "
            "`accepted` after the other side accepts."
        ),
        examples=["pending", "accepted"],
    )
    action_user_id: int = Field(
        ...,
        ge=1,
        description=(
            "User who triggered the most recent state change on this row. "
            "When `status='pending'`, this is the sender of the request — "
            "the client compares it with the current user to render "
            "incoming-vs-sent."
        ),
        examples=[1],
    )
    updated_at: datetime = Field(
        ...,
        description=(
            "UTC timestamp of the most recent status change. The "
            "relationships list is sorted by this column DESC so the latest "
            "accepted friend / latest incoming request lands at the top."
        ),
        examples=["2026-05-28T12:00:00Z"],
    )
    is_friend_of_friend: bool = Field(
        default=False,
        description=(
            "True when the *other* party in this row is friends-of-friends with the "
            "current user — i.e. there exists a third user who is accepted friends "
            "with both. The Friends → Pending tab uses this to honor the user's "
            "Content & Social → Friend Requests → 'Friend of friends' toggle."
        ),
        examples=[True],
    )
    shares_server: bool = Field(
        default=False,
        description=(
            "True when the *other* party in this row shares at least one server "
            "membership with the current user. The Friends → Pending tab uses this "
            "to honor the Content & Social → Friend Requests → 'Server members' "
            "toggle."
        ),
        examples=[True],
    )


relationships_router = APIRouter(tags=["Relationships"])


@relationships_router.get(
    "/users/@me/relationships",
    response_model=List[FriendResponse],
    summary="List the current user's relationships",
    description=(
        "Returns every `pending` and `accepted` friendship the current user is "
        "party to, ordered by `updated_at` descending (newest-first) so a "
        "just-accepted friend lands at the top of the list. The Friends → All "
        "tab and the DM sidebar both render against this endpoint."
    ),
    response_description="Array of friendship rows, newest-first by `updated_at`.",
    responses={200: {"description": "OK."}},
)
def list_relationships(
    db: Session = DbSession,
    limit: int = Query(
        default=100,
        ge=1,
        le=1000,
        description="Max rows to return, newest first. 1–1000, default 100.",
    ),
) -> List[FriendResponse]:
    me = settings.current_user_id
    rows = db.execute(
        select(Friend)
        .where((Friend.user_id1 == me) | (Friend.user_id2 == me))
        .order_by(Friend.updated_at.desc())
        .limit(limit)
    ).scalars().all()

    # Compute per-row origin metadata (friend-of-friend, shares-server). Three
    # batch queries cover the whole list regardless of row count.
    my_friend_rows = db.execute(
        select(Friend).where(
            ((Friend.user_id1 == me) | (Friend.user_id2 == me))
            & (Friend.status == "accepted")
        )
    ).scalars().all()
    my_friend_ids: set[int] = {
        (r.user_id1 if r.user_id1 != me else r.user_id2) for r in my_friend_rows
    }

    fof_ids: set[int] = set()
    if my_friend_ids:
        fof_rows = db.execute(
            select(Friend).where(
                ((Friend.user_id1.in_(my_friend_ids)) | (Friend.user_id2.in_(my_friend_ids)))
                & (Friend.status == "accepted")
            )
        ).scalars().all()
        for r in fof_rows:
            for uid in (r.user_id1, r.user_id2):
                if uid != me and uid not in my_friend_ids:
                    fof_ids.add(uid)

    my_server_ids = set(
        db.execute(
            select(ServerMember.server_id).where(ServerMember.user_id == me)
        ).scalars().all()
    )
    shared_server_user_ids: set[int] = set()
    if my_server_ids:
        shared_server_user_ids = set(
            db.execute(
                select(ServerMember.user_id).where(
                    ServerMember.server_id.in_(my_server_ids)
                    & (ServerMember.user_id != me)
                )
            ).scalars().all()
        )

    result: List[FriendResponse] = []
    for r in rows:
        other = r.user_id1 if r.user_id1 != me else r.user_id2
        base = FriendResponse.model_validate(r)
        result.append(
            base.model_copy(update={
                "is_friend_of_friend": other in fof_ids,
                "shares_server":       other in shared_server_user_ids,
            })
        )
    return result


class FriendRequestByUsername(BaseModel):
    """Request body for sending a friend request by username."""

    username: str = Field(
        ...,
        min_length=2,
        max_length=32,
        pattern=r"^[A-Za-z0-9._]+$",
        description="Target username to friend-request (case-insensitive lookup).",
        examples=["alex_morgan"],
    )


def _upsert_pending_friend(db: Session, me: int, target_id: int) -> None:
    """Insert a new pending request, or accept an incoming one from `target_id`.

    - Brand-new pair → insert with `status='pending'`.
    - Incoming pending request from the target → flip to `'accepted'`.
    - Already accepted → 409 "You're already friends with that user!"
    - Outgoing pending request still in flight → 409 "Friend request already sent."
    """
    if target_id == me:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot friend yourself."
        )
    a, b = (me, target_id) if me < target_id else (target_id, me)
    existing = db.get(Friend, (a, b))
    if existing is None:
        db.add(Friend(user_id1=a, user_id2=b, status="pending", action_user_id=me))
        return
    if existing.status == "accepted":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You're already friends with that user!",
        )
    # status == "pending" past this point
    if existing.action_user_id == me:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Friend request already sent.",
        )
    existing.status = "accepted"


@relationships_router.post(
    "/users/@me/relationships",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Send a friend request by username",
    description=(
        "Discord-shaped username-based friend request. Matches "
        "`POST /users/@me/relationships` with body `{ \"username\": \"...\" }`. "
        "Returns 404 if no user with that username exists."
    ),
    responses={
        204: {"description": "Friend request sent."},
        400: {"description": "Invalid username or self-friend.", "model": ErrorResponse},
        404: {"description": "Username not found.", "model": ErrorResponse},
        409: {
            "description": "Already friends or request already sent.",
            "model": ErrorResponse,
        },
    },
)
def add_friend_by_username(
    payload: FriendRequestByUsername, db: Session = DbSession
) -> None:
    me = settings.current_user_id
    needle = payload.username.strip().lower()
    target = db.execute(
        select(User).where(
            func.lower(User.username) == needle, User.deleted_at.is_(None)
        )
    ).scalar_one_or_none()
    if target is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="User not found."
        )
    _upsert_pending_friend(db, me, target.user_id)
    db.commit()


@relationships_router.put(
    "/users/@me/relationships/{target_user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Send / accept a friend request",
    responses={204: {"description": "Updated."}, 409: {"description": "Conflict.", "model": ErrorResponse}},
)
def add_friend(
    target_user_id: int = Path(..., ge=1, description="Target user id."),
    db: Session = DbSession,
) -> None:
    _upsert_pending_friend(db, settings.current_user_id, target_user_id)
    db.commit()


@relationships_router.delete(
    "/users/@me/relationships/{target_user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Remove a friend",
    responses={204: {"description": "Removed."}},
)
def remove_friend(
    target_user_id: int = Path(..., ge=1, description="Target user id."),
    db: Session = DbSession,
) -> None:
    me = settings.current_user_id
    a, b = (me, target_user_id) if me < target_user_id else (target_user_id, me)
    existing = db.get(Friend, (a, b))
    if existing is None:
        return
    db.delete(existing)
    db.commit()


class BlockedUserResponse(OrmModel):
    """One row from the `blocks` table for the current user (the blocker).

    The client uses the returned `blocked_id` set to collapse messages authored
    by blocked users into a "N blocked messages — Show" divider in the chat.
    """

    blocked_id: int = Field(
        ...,
        ge=1,
        description="User id the current user has blocked.",
        examples=[10],
    )
    created_at: datetime = Field(
        ...,
        description="UTC timestamp when the block was created.",
        examples=["2026-05-28T12:00:00Z"],
    )


@relationships_router.get(
    "/users/@me/blocks",
    response_model=List[BlockedUserResponse],
    summary="List the current user's blocked users",
    description=(
        "Returns every user the current user has blocked, newest-first by "
        "`created_at`.\n\n"
        "**Business Context:** The web client fetches this once and keeps the "
        "set of `blocked_id`s in memory; message lists then collapse any run of "
        "messages from blocked authors into a single "
        "`N blocked messages — Show` divider that can be expanded inline."
    ),
    response_description="Array of blocked-user rows, newest-first by `created_at`.",
    responses={200: {"description": "OK."}},
)
def list_blocks(
    db: Session = DbSession,
    limit: int = Query(
        default=1000,
        ge=1,
        le=1000,
        description="Max rows to return, newest first. 1–1000, default 1000.",
    ),
) -> List[BlockedUserResponse]:
    me = settings.current_user_id
    rows = db.execute(
        select(Block)
        .where(Block.blocker_id == me)
        .order_by(Block.created_at.desc())
        .limit(limit)
    ).scalars().all()
    return [
        BlockedUserResponse(blocked_id=r.blocked_id, created_at=r.created_at)
        for r in rows
    ]


@relationships_router.put(
    "/users/@me/blocks/{target_user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Block a user",
    responses={204: {"description": "Blocked."}},
)
def block_user(
    target_user_id: int = Path(..., ge=1, description="Target user id."),
    db: Session = DbSession,
) -> None:
    me = settings.current_user_id
    if target_user_id == me:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot block yourself."
        )
    if db.get(Block, (me, target_user_id)) is None:
        db.add(Block(blocker_id=me, blocked_id=target_user_id))
        db.commit()


@relationships_router.delete(
    "/users/@me/blocks/{target_user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Unblock a user",
)
def unblock_user(
    target_user_id: int = Path(..., ge=1, description="Target user id."),
    db: Session = DbSession,
) -> None:
    row = db.get(Block, (settings.current_user_id, target_user_id))
    if row is not None:
        db.delete(row)
        db.commit()


@relationships_router.put(
    "/users/@me/ignores/{target_user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Ignore a user",
)
def ignore_user(
    target_user_id: int = Path(..., ge=1, description="Target user id."),
    db: Session = DbSession,
) -> None:
    me = settings.current_user_id
    if target_user_id == me:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot ignore yourself.",
        )
    if db.get(IgnoredUser, (me, target_user_id)) is None:
        db.add(IgnoredUser(ignorer_id=me, ignored_id=target_user_id))
        db.commit()


class IgnoredUserResponse(OrmModel):
    """One row from the `ignored_users` table for the current user (the ignorer).

    The client uses the returned `ignored_id` set to collapse messages authored
    by ignored users into a "N ignored messages — Show" divider in the chat.
    """

    ignored_id: int = Field(
        ...,
        ge=1,
        description="User id the current user has ignored.",
        examples=[10],
    )
    created_at: datetime = Field(
        ...,
        description="UTC timestamp when the ignore was created.",
        examples=["2026-05-28T12:00:00Z"],
    )


@relationships_router.get(
    "/users/@me/ignores",
    response_model=List[IgnoredUserResponse],
    summary="List the current user's ignored users",
    description=(
        "Returns every user the current user has ignored, newest-first by "
        "`created_at`.\n\n"
        "**Business Context:** Like blocks, the web client keeps the set of "
        "`ignored_id`s in memory; message lists collapse any run of messages "
        "from ignored authors into a `N ignored messages — Show` divider that "
        "can be expanded inline. Ignoring is softer than blocking — the other "
        "user can still message you."
    ),
    response_description="Array of ignored-user rows, newest-first by `created_at`.",
    responses={200: {"description": "OK."}},
)
def list_ignores(
    db: Session = DbSession,
    limit: int = Query(
        default=1000,
        ge=1,
        le=1000,
        description="Max rows to return, newest first. 1–1000, default 1000.",
    ),
) -> List[IgnoredUserResponse]:
    me = settings.current_user_id
    rows = db.execute(
        select(IgnoredUser)
        .where(IgnoredUser.ignorer_id == me)
        .order_by(IgnoredUser.created_at.desc())
        .limit(limit)
    ).scalars().all()
    return [
        IgnoredUserResponse(ignored_id=r.ignored_id, created_at=r.created_at)
        for r in rows
    ]


@relationships_router.delete(
    "/users/@me/ignores/{target_user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Unignore a user",
    responses={204: {"description": "Unignored."}},
)
def unignore_user(
    target_user_id: int = Path(..., ge=1, description="Target user id."),
    db: Session = DbSession,
) -> None:
    row = db.get(IgnoredUser, (settings.current_user_id, target_user_id))
    if row is not None:
        db.delete(row)
        db.commit()


class UserNotePayload(BaseModel):
    """Body for `PUT /users/@me/notes/{target_user_id}` — set or update the
    private note the current user keeps about another user. The note is
    visible only to the author and is stored verbatim (no markdown render)."""

    note: str = Field(
        ...,
        max_length=256,
        description=(
            "Personal note text. Empty string is allowed and clears the "
            "displayed note while keeping the row. Capped at 256 chars to "
            "match Discord's profile-note limit."
        ),
        examples=["Met at the team off-site"],
    )


class UserNoteResponse(BaseModel):
    """Response for `GET /users/@me/notes/{target_user_id}`. Always returns
    a `note` field — empty string when the current user has not written one
    for this target, so the client never has to special-case 404s."""

    note: str = Field(
        ...,
        description=(
            "The author's private note about the target user. Empty string "
            "when no note has been set."
        ),
        examples=["Met at the team off-site", ""],
    )


@relationships_router.get(
    "/users/@me/notes/{target_user_id}",
    response_model=UserNoteResponse,
    summary="Get the private note for a user",
    description=(
        "Returns the current user's private note about `target_user_id`. "
        "When no note row exists, returns `{ \"note\": \"\" }` rather than "
        "a 404 — the profile modal seeds its textarea from this endpoint."
    ),
    response_description="The note text (empty string if unset).",
    responses={200: {"description": "OK."}},
)
def get_user_note(
    target_user_id: int = Path(..., ge=1, description="Target user id."),
    db: Session = DbSession,
) -> UserNoteResponse:
    me = settings.current_user_id
    existing = db.get(UserNote, (me, target_user_id))
    return UserNoteResponse(note=existing.note if existing is not None else "")


@relationships_router.put(
    "/users/@me/notes/{target_user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Set the private note for a user",
)
def set_user_note(
    payload: UserNotePayload,
    target_user_id: int = Path(..., ge=1, description="Target user id."),
    db: Session = DbSession,
) -> None:
    me = settings.current_user_id
    existing = db.get(UserNote, (me, target_user_id))
    if existing is None:
        db.add(UserNote(author_id=me, target_id=target_user_id, note=payload.note))
    else:
        existing.note = payload.note
    db.commit()


class FriendNicknamePayload(BaseModel):
    """Body for `PUT /users/@me/nicknames/{target_user_id}` — set the current
    user's private friend nickname for another user. Visible only to the author
    in their own DM list (Discord's "Add Friend Nickname")."""

    nickname: str = Field(
        ...,
        min_length=1,
        max_length=32,
        description=(
            "Personal friend nickname for the target user (the DM main name), "
            "shown only to the author. Capped at 32 chars to match Discord's "
            "friend-nickname limit. Use the DELETE endpoint to clear it ('Reset "
            "Friend Nickname'). The 'AKA' label is driven separately by the "
            "target's server nickname — see `PATCH /guilds/{id}/members/{id}`."
        ),
        examples=["aryan"],
    )


class FriendNicknameResponse(BaseModel):
    """Response for `GET /users/@me/nicknames/{target_user_id}`. All fields are
    `null` when the current user has set neither a friend nickname nor a server
    nickname for this target, so the client never has to special-case 404s.

    Two independent names surface in the DM:
      • `nickname` — the DM-only friend nickname → the main name slot.
      • `source_server_nickname` — the target's server nickname in
        `source_server_id` → shown after "AKA" in the DM header.
    """

    nickname: Optional[str] = Field(
        default=None,
        description=(
            "The author's private friend nickname for the target user (the DM "
            "main name), or `null` when none is set."
        ),
        examples=["aryan", None],
    )
    source_server_id: Optional[int] = Field(
        default=None,
        description=(
            "Id of the server whose nickname feeds the DM header's 'AKA' label "
            "(first-set-wins). `null` when unset / the source server was deleted."
        ),
        examples=[1, None],
    )
    source_server_name: Optional[str] = Field(
        default=None,
        description=(
            "Name of the source server — what the DM header's 'AKA' tooltip "
            "shows (e.g. \"kartikayy's server\"). `null` when there's no source."
        ),
        examples=["kartikayy's server", None],
    )
    source_server_nickname: Optional[str] = Field(
        default=None,
        description=(
            "The target's server nickname (`server_members.nickname`) in the "
            "source server — the value shown after 'AKA' in the DM header. "
            "`null` when no server nickname is set there."
        ),
        examples=["Manish", None],
    )


class FriendNicknameEntry(BaseModel):
    """One row in the bulk friend-nickname map (`GET /users/@me/nicknames`).

    The DM surfaces read the whole map once and overlay the friend nickname over
    each user's display name (main slot) + the source-server nickname after
    "AKA" — so they don't issue a per-target GET per conversation. A row is
    included when the user has set EITHER a friend nickname OR a server nickname
    (recorded via `source_server_id`) for the target.
    """

    target_id: int = Field(
        ...,
        ge=1,
        description="The user the current user set a friend / server nickname for.",
        examples=[123456],
    )
    nickname: Optional[str] = Field(
        default=None,
        max_length=32,
        description=(
            "The author's private friend nickname for that user (DM main name), "
            "or `null` when only a server nickname is set."
        ),
        examples=["aryan", None],
    )
    source_server_id: Optional[int] = Field(
        default=None,
        description="Id of the server whose nickname feeds the 'AKA' label (or null).",
        examples=[1, None],
    )
    source_server_name: Optional[str] = Field(
        default=None,
        description=(
            "Name of the source server — drives the DM header 'AKA' tooltip. "
            "`null` when there's no source server."
        ),
        examples=["kartikayy's server", None],
    )
    source_server_nickname: Optional[str] = Field(
        default=None,
        description=(
            "The target's server nickname in the source server — the 'AKA' value "
            "in the DM header. `null` when none is set there."
        ),
        examples=["Manish", None],
    )


@relationships_router.get(
    "/users/@me/nicknames",
    response_model=List[FriendNicknameEntry],
    summary="List all friend / server nicknames for the DM surfaces",
    description=(
        "Returns every row where the current user has set a friend nickname "
        "(DM main name) OR a server nickname (the 'AKA' label) for a target, as "
        "`[{ target_id, nickname, source_server_id, source_server_name, "
        "source_server_nickname }]`. The DM surfaces fetch this once and overlay "
        "the friend nickname over each recipient's display name, plus the source "
        "server's nickname after 'AKA' — shown only in the author's own DMs."
    ),
    response_description="Every (target_id, friend/server nickname) row the current user has.",
    responses={200: {"description": "OK."}},
)
def list_friend_nicknames(db: Session = DbSession) -> List[FriendNicknameEntry]:
    me = settings.current_user_id
    # One query: the note row, the source server's name (tooltip), and the
    # target's server nickname in that source server (the "AKA" value). Both
    # joins are LEFT so a deleted server / absent member row → null, not a drop.
    # Include rows with EITHER a friend nickname OR a source server recorded.
    rows = db.execute(
        select(
            UserNote.target_id,
            UserNote.nickname,
            UserNote.source_server_id,
            Server.name.label("source_server_name"),
            ServerMember.nickname.label("source_server_nickname"),
        )
        .outerjoin(Server, Server.server_id == UserNote.source_server_id)
        .outerjoin(
            ServerMember,
            (ServerMember.server_id == UserNote.source_server_id)
            & (ServerMember.user_id == UserNote.target_id),
        )
        .where(
            UserNote.author_id == me,
            (UserNote.nickname.is_not(None))
            | (UserNote.source_server_id.is_not(None)),
        )
    ).all()
    return [
        FriendNicknameEntry(
            target_id=r.target_id,
            nickname=r.nickname,
            source_server_id=r.source_server_id,
            source_server_name=r.source_server_name,
            source_server_nickname=r.source_server_nickname,
        )
        for r in rows
    ]


@relationships_router.get(
    "/users/@me/nicknames/{target_user_id}",
    response_model=FriendNicknameResponse,
    summary="Get the friend / server nickname for a user",
    description=(
        "Returns the current user's friend nickname (DM main name) for "
        "`target_user_id`, plus the source server and the target's server "
        "nickname there (the 'AKA' value). All fields are `null` when nothing is "
        "set — returns 200, never a 404 — so the Add-Friend-Nickname modal can "
        "seed its field from this endpoint."
    ),
    response_description="The friend nickname + source-server 'AKA' info (nulls if unset).",
    responses={200: {"description": "OK."}},
)
def get_friend_nickname(
    target_user_id: int = Path(..., ge=1, description="Target user id."),
    db: Session = DbSession,
) -> FriendNicknameResponse:
    me = settings.current_user_id
    existing = db.get(UserNote, (me, target_user_id))
    if existing is None:
        return FriendNicknameResponse()
    source_name: str | None = None
    source_nick: str | None = None
    if existing.source_server_id is not None:
        src = db.get(Server, existing.source_server_id)
        source_name = src.name if src is not None else None
        member = db.execute(
            select(ServerMember.nickname).where(
                ServerMember.server_id == existing.source_server_id,
                ServerMember.user_id == target_user_id,
            )
        ).scalar_one_or_none()
        source_nick = member
    return FriendNicknameResponse(
        nickname=existing.nickname,
        source_server_id=existing.source_server_id,
        source_server_name=source_name,
        source_server_nickname=source_nick,
    )


@relationships_router.put(
    "/users/@me/nicknames/{target_user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Set the friend nickname for a user",
    description=(
        "Sets the current user's private friend nickname for `target_user_id`. "
        "Reuses the `user_notes` row for the `(author, target)` pair (seeding an "
        "empty note when none exists yet). Visible only to the author."
    ),
    responses={204: {"description": "Nickname saved."}},
)
def set_friend_nickname(
    payload: FriendNicknamePayload,
    target_user_id: int = Path(..., ge=1, description="Target user id."),
    db: Session = DbSession,
) -> None:
    me = settings.current_user_id
    existing = db.get(UserNote, (me, target_user_id))
    if existing is None:
        # Only sets the DM main-name nickname. `source_server_id` (the "AKA"
        # link) is owned by the server-nickname flow, never by this endpoint.
        db.add(
            UserNote(
                author_id=me,
                target_id=target_user_id,
                note="",
                nickname=payload.nickname,
            )
        )
    else:
        existing.nickname = payload.nickname
    db.commit()


@relationships_router.delete(
    "/users/@me/nicknames/{target_user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Reset the friend nickname for a user",
    description=(
        "Clears the current user's friend nickname for `target_user_id` "
        "('Reset Friend Nickname'). Idempotent — returns 204 even when no "
        "nickname was set. The `user_notes` row (and any note text) is kept."
    ),
    responses={204: {"description": "Nickname cleared (or already absent)."}},
)
def reset_friend_nickname(
    target_user_id: int = Path(..., ge=1, description="Target user id."),
    db: Session = DbSession,
) -> None:
    me = settings.current_user_id
    existing = db.get(UserNote, (me, target_user_id))
    if existing is not None and existing.nickname is not None:
        # Only clears the DM main-name nickname. `source_server_id` belongs to
        # the independent server-nickname / "AKA" link and is left untouched —
        # clearing the friend nickname must not drop the AKA label.
        existing.nickname = None
        db.commit()
