"""Discord-shaped user endpoints under ``/api``.

Mirrors:
- ``GET /users/@me`` — current user (single-user instance)
- ``GET /users/{user_id}`` — by id
- ``PATCH /users/@me`` — modify own profile
- ``GET /users/@me/profile`` — extended profile row
- ``PATCH /users/@me/profile`` — update show_legacy_badge / server_tag_guild_id
- ``POST /users/@me/avatar`` — upload a new avatar image
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, File, HTTPException, Query, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import DbSession, resolve_user_id
from app.models.servers import Server, ServerMember
from app.models.social import Friend
from app.models.users import CustomStatus, User, UserProfile
from app.schemas.common import ErrorResponse
from app.schemas.users import (
    CustomStatusResponse,
    CustomStatusUpdate,
    MutualFriend,
    MutualServer,
    UserProfileResponse,
    UserProfileUpdate,
    UserResponse,
    UserUpdate,
)

router = APIRouter(prefix="/users", tags=["Users"])


def _parse_id_list(raw: str) -> list[int]:
    parsed: list[int] = []
    for chunk in raw.split(","):
        chunk = chunk.strip()
        if not chunk:
            continue
        try:
            value = int(chunk)
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Invalid id `{chunk}` in `ids` parameter.",
            ) from exc
        if value < 1:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Ids must be positive integers.",
            )
        parsed.append(value)
    return parsed


@router.get(
    "",
    response_model=list[UserResponse],
    summary="Lookup users by username or batch by id",
    description=(
        "Returns users matching the given query. Two mutually exclusive modes:\n\n"
        "- `?username=<name>`: case-insensitive exact match by default; pass "
        "`prefix=true` for prefix match. Used by the Friends → Add Friend flow.\n"
        "- `?ids=1,2,3`: batch lookup by primary key. Used by list views that "
        "need to resolve many user ids in one round-trip instead of N separate "
        "calls to `/api/users/{id}`. Capped at 100 ids per request."
    ),
    response_description="Array of matching users (empty if none).",
    responses={
        200: {"description": "OK."},
        422: {"description": "Invalid query.", "model": ErrorResponse},
    },
)
def lookup_users(
    db: Session = DbSession,
    username: str | None = Query(
        default=None,
        min_length=1,
        max_length=32,
        description="Username to look up. Mutually exclusive with `ids`.",
    ),
    ids: str | None = Query(
        default=None,
        description=(
            "Comma-separated list of user ids (e.g. `1,2,3`). Mutually exclusive "
            "with `username`. Max 100 ids per request."
        ),
    ),
    prefix: bool = Query(default=False, description="If true, match usernames starting with `username`."),
    limit: int = Query(default=10, ge=1, le=50, description="Max results when looking up by `username`."),
) -> list[UserResponse]:
    if (username is None) == (ids is None):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Specify exactly one of `username` or `ids`.",
        )
    if ids is not None:
        id_list = _parse_id_list(ids)
        if len(id_list) > 100:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="At most 100 ids may be requested per call.",
            )
        if not id_list:
            return []
        rows = db.execute(
            select(User).where(User.user_id.in_(id_list), User.deleted_at.is_(None))
        ).scalars().all()
        return [UserResponse.model_validate(r) for r in rows]

    assert username is not None
    needle = username.strip().lower()
    if not needle:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Username must contain at least one non-space character.",
        )
    stmt = select(User).where(User.deleted_at.is_(None))
    if prefix:
        escaped = needle.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        stmt = stmt.where(func.lower(User.username).like(f"{escaped}%", escape="\\"))
    else:
        stmt = stmt.where(func.lower(User.username) == needle)
    rows = db.execute(stmt.limit(limit)).scalars().all()
    return [UserResponse.model_validate(r) for r in rows]


def _get_user_or_404(db: Session, user_id: int) -> User:
    user = db.get(User, user_id)
    if user is None or user.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="User not found."
        )
    return user


def _get_or_create_profile(db: Session, user_id: int) -> UserProfile:
    """Return the UserProfile row, creating a default one if absent."""
    profile = db.get(UserProfile, user_id)
    if profile is None:
        profile = UserProfile(user_id=user_id)
        db.add(profile)
        db.flush()
    return profile


def _build_user_response(user: User, profile: UserProfile | None) -> UserResponse:
    data = {
        "user_id": user.user_id,
        "username": user.username,
        "display_name": user.display_name,
        "email": user.email,
        "phone": user.phone,
        "password": user.password_hash or None,
        "avatar_url": user.avatar_url,
        "banner_url": user.banner_url,
        "banner_color": user.banner_color,
        "bio": user.bio,
        "pronouns": user.pronouns,
        "status": user.status,
        "account_created_at": user.account_created_at,
        "created_at": user.created_at,
        "updated_at": user.updated_at,
        "show_legacy_badge": bool(profile.show_legacy_badge) if profile else True,
        "server_tag_guild_id": profile.server_tag_guild_id if profile else None,
    }
    return UserResponse.model_validate(data)


@router.get(
    "/{user_id}",
    response_model=UserResponse,
    summary="Get a user by id",
    description=(
        "Returns the user object matching the given id. "
        "The literal string `@me` resolves to the signed-in user "
        "(`settings.current_user_id`). Returns 404 if the user has been "
        "soft-deleted or does not exist. Includes embedded `show_legacy_badge` "
        "and `server_tag_guild_id` from the `user_profile` row."
    ),
    response_description="The full user object with embedded profile fields.",
    responses={
        200: {"description": "User found."},
        404: {"description": "User not found.", "model": ErrorResponse},
    },
)
def get_user(user_id: str, db: Session = DbSession) -> UserResponse:
    resolved = resolve_user_id(user_id)
    user = _get_user_or_404(db, resolved)
    profile = db.get(UserProfile, resolved)
    return _build_user_response(user, profile)


@router.get(
    "/{user_id}/mutual-servers",
    response_model=list[MutualServer],
    summary="List servers shared with a user",
    description=(
        "**Business Context.** Backs the user-profile popout's "
        "\"N Mutual Servers\" row + icon facepile. Returns the guilds that "
        "BOTH the signed-in user (`settings.current_user_id`) and the target "
        "`user_id` belong to.\n\n"
        "**Filtering / Sorting.** Intersection of the two members' guild sets, "
        "ordered by guild name. Excludes self-comparison (`@me` → empty)."
    ),
    response_description="The shared guilds (may be empty).",
    responses={
        200: {"description": "Shared guilds (possibly empty)."},
        404: {"description": "Target user not found.", "model": ErrorResponse},
    },
)
def list_mutual_servers(user_id: str, db: Session = DbSession) -> list[MutualServer]:
    from app.config import settings

    resolved = resolve_user_id(user_id)
    _get_user_or_404(db, resolved)
    me = settings.current_user_id
    if resolved == me:
        return []
    my_server_ids = set(
        db.execute(
            select(ServerMember.server_id).where(ServerMember.user_id == me)
        ).scalars().all()
    )
    if not my_server_ids:
        return []
    rows = db.execute(
        select(Server.server_id, Server.name, Server.icon_url)
        .join(ServerMember, ServerMember.server_id == Server.server_id)
        .where(
            ServerMember.user_id == resolved,
            ServerMember.server_id.in_(my_server_ids),
        )
        .order_by(Server.name)
    ).all()
    return [
        MutualServer(server_id=r.server_id, name=r.name, icon_url=r.icon_url)
        for r in rows
    ]


def _accepted_friend_ids(db: Session, user_id: int) -> set[int]:
    """Return the set of user ids that `user_id` is accepted friends with."""
    rows = db.execute(
        select(Friend).where(
            ((Friend.user_id1 == user_id) | (Friend.user_id2 == user_id))
            & (Friend.status == "accepted")
        )
    ).scalars().all()
    return {
        (r.user_id1 if r.user_id1 != user_id else r.user_id2) for r in rows
    }


@router.get(
    "/{user_id}/mutual-friends",
    response_model=list[MutualFriend],
    summary="List friends shared with a user",
    description=(
        "**Business Context.** Backs the user-profile modal's "
        "\"N Mutual Friends\" tab. Returns the users that are accepted "
        "friends with BOTH the signed-in user (`settings.current_user_id`) "
        "and the target `user_id`.\n\n"
        "**Filtering / Sorting.** Intersection of the two friend sets, ordered "
        "by display name then username. Excludes self-comparison (`@me` → empty)."
    ),
    response_description="The shared friends (may be empty).",
    responses={
        200: {"description": "Shared friends (possibly empty)."},
        404: {"description": "Target user not found.", "model": ErrorResponse},
    },
)
def list_mutual_friends(user_id: str, db: Session = DbSession) -> list[MutualFriend]:
    from app.config import settings

    resolved = resolve_user_id(user_id)
    _get_user_or_404(db, resolved)
    me = settings.current_user_id
    if resolved == me:
        return []

    mutual_ids = _accepted_friend_ids(db, me) & _accepted_friend_ids(db, resolved)
    if not mutual_ids:
        return []

    users = db.execute(
        select(User)
        .where(User.user_id.in_(mutual_ids), User.deleted_at.is_(None))
        .order_by(func.coalesce(User.display_name, User.username), User.username)
    ).scalars().all()
    return [
        MutualFriend(
            user_id=u.user_id,
            username=u.username,
            display_name=u.display_name,
            avatar_url=u.avatar_url,
            status=u.status,
        )
        for u in users
    ]


@router.patch(
    "/{user_id}",
    response_model=UserResponse,
    summary="Modify a user (only `@me` is allowed)",
    description=(
        "Updates the signed-in user's profile fields. Only `@me` is accepted "
        "for the path parameter — the API rejects attempts to modify another "
        "user with HTTP 403, matching Discord's behavior."
    ),
    response_description="The updated user object.",
    responses={
        200: {"description": "User updated."},
        403: {"description": "Cannot modify another user.", "model": ErrorResponse},
        404: {"description": "User not found.", "model": ErrorResponse},
        409: {"description": "Username or email already taken.", "model": ErrorResponse},
    },
)
def patch_user(user_id: str, payload: UserUpdate, db: Session = DbSession) -> UserResponse:
    target_id = resolve_user_id(user_id)
    from app.config import settings

    if target_id != settings.current_user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the current user (@me) may be modified.",
        )
    user = _get_user_or_404(db, target_id)
    updates = payload.model_dump(exclude_unset=True)
    # `password` on the wire writes into the `password_hash` column.
    if "password" in updates:
        updates["password_hash"] = updates.pop("password") or ""
    new_username = updates.get("username")
    if new_username and new_username != user.username:
        clash = db.execute(
            select(User.user_id).where(
                User.username == new_username, User.user_id != user.user_id
            )
        ).scalar_one_or_none()
        if clash is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Username already taken.",
            )
    new_email = updates.get("email")
    if new_email and new_email != user.email:
        clash = db.execute(
            select(User.user_id).where(
                User.email == new_email, User.user_id != user.user_id
            )
        ).scalar_one_or_none()
        if clash is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Email already in use.",
            )
    for field, value in updates.items():
        setattr(user, field, value)
    try:
        db.commit()
    except IntegrityError as err:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Username or email already in use.",
        ) from err
    db.refresh(user)
    profile = db.get(UserProfile, target_id)
    return _build_user_response(user, profile)


@router.get(
    "/@me/profile",
    response_model=UserProfileResponse,
    summary="Get the current user's extended profile",
    description=(
        "Returns the `user_profile` extension row for the signed-in user. "
        "Creates a default row (all nulls, `show_legacy_badge=true`) if one "
        "does not yet exist."
    ),
    response_description="The user profile row.",
    responses={
        200: {"description": "Profile found or created."},
    },
)
def get_my_profile(db: Session = DbSession) -> UserProfileResponse:
    from app.config import settings

    profile = _get_or_create_profile(db, settings.current_user_id)
    db.commit()
    return UserProfileResponse.model_validate(profile)


@router.patch(
    "/@me/profile",
    response_model=UserProfileResponse,
    summary="Update the current user's extended profile",
    description=(
        "Updates `show_legacy_badge` and/or `server_tag_guild_id` on the "
        "`user_profile` row. Creates the row if it does not exist. "
        "Only `@me` is supported."
    ),
    response_description="The updated profile row.",
    responses={
        200: {"description": "Profile updated."},
        404: {"description": "Referenced guild not found.", "model": ErrorResponse},
    },
)
def patch_my_profile(
    payload: UserProfileUpdate, db: Session = DbSession
) -> UserProfileResponse:
    from app.config import settings

    profile = _get_or_create_profile(db, settings.current_user_id)
    data = payload.model_dump(exclude_unset=True)
    if "show_legacy_badge" in data and data["show_legacy_badge"] is not None:
        profile.show_legacy_badge = 1 if data["show_legacy_badge"] else 0
    if "server_tag_guild_id" in data:
        guild_id = data["server_tag_guild_id"]
        if guild_id is not None:
            guild = db.get(Server, guild_id)
            if guild is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Referenced guild not found.",
                )
        profile.server_tag_guild_id = guild_id
    db.commit()
    db.refresh(profile)
    return UserProfileResponse.model_validate(profile)


_ALLOWED_AVATAR_MIME: frozenset[str] = frozenset(
    {"image/jpeg", "image/png", "image/gif", "image/webp"}
)
_AVATAR_EXTENSIONS: dict[str, str] = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/gif": "gif",
    "image/webp": "webp",
}
_AVATAR_MAX_BYTES: int = 8 * 1024 * 1024  # 8 MB


@router.post(
    "/@me/avatar",
    response_model=UserResponse,
    summary="Upload a new avatar image",
    description=(
        "**Business Context:** Replaces the signed-in user's avatar with the uploaded image file. "
        "Saves the file to `frontend/public/uploads/avatars/` so Next.js serves it as a static asset. "
        "\n\n**Side Effects:** Updates `user.avatar_url` in the database and returns the updated user object."
    ),
    response_description="The updated user object with the new avatar_url.",
    responses={
        200: {"description": "Avatar updated successfully."},
        400: {
            "description": "Unsupported file type or file too large.",
            "model": ErrorResponse,
        },
    },
)
async def upload_avatar(
    file: UploadFile = File(
        ...,
        description="Image file (JPEG, PNG, GIF, WebP). Maximum 8 MB.",
    ),
    db: Session = DbSession,
) -> UserResponse:
    from app.config import APP_ROOT, settings

    content_type = (file.content_type or "").split(";")[0].strip().lower()
    if content_type not in _ALLOWED_AVATAR_MIME:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{content_type}'. Allowed: JPEG, PNG, GIF, WebP.",
        )

    content = await file.read()
    if len(content) > _AVATAR_MAX_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File too large ({len(content) // 1024} KB). Maximum size is 8 MB.",
        )

    ext = _AVATAR_EXTENSIONS[content_type]
    avatar_dir = APP_ROOT / "frontend" / "public" / "uploads" / "avatars"
    avatar_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{settings.current_user_id}_{uuid.uuid4().hex[:12]}.{ext}"
    (avatar_dir / filename).write_bytes(content)

    user = _get_user_or_404(db, settings.current_user_id)
    user.avatar_url = f"/uploads/avatars/{filename}"
    db.commit()
    db.refresh(user)
    profile = db.get(UserProfile, settings.current_user_id)
    return _build_user_response(user, profile)


_ALLOWED_BANNER_MIME: frozenset[str] = frozenset({"image/jpeg", "image/png", "image/gif", "image/webp"})
_BANNER_EXTENSIONS: dict[str, str] = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/gif": "gif",
    "image/webp": "webp",
}
_BANNER_MAX_BYTES: int = 10 * 1024 * 1024  # 10 MB


@router.post(
    "/@me/banner",
    response_model=UserResponse,
    summary="Upload a new banner image",
    description=(
        "**Business Context:** Replaces the signed-in user's profile banner with the uploaded image. "
        "Saves the file to `frontend/public/uploads/banners/` so Next.js serves it as a static asset. "
        "\n\n**Side Effects:** Updates `user.banner_url` in the database."
    ),
    response_description="The updated user object with the new banner_url.",
    responses={
        200: {"description": "Banner updated successfully."},
        400: {"description": "Unsupported file type or file too large.", "model": ErrorResponse},
    },
)
async def upload_banner(
    file: UploadFile = File(..., description="Image file (JPEG, PNG, GIF, WebP). Maximum 10 MB."),
    db: Session = DbSession,
) -> UserResponse:
    from app.config import APP_ROOT, settings

    content_type = (file.content_type or "").split(";")[0].strip().lower()
    if content_type not in _ALLOWED_BANNER_MIME:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{content_type}'. Allowed: JPEG, PNG, GIF, WebP.",
        )
    content = await file.read()
    if len(content) > _BANNER_MAX_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File too large ({len(content) // 1024} KB). Maximum size is 10 MB.",
        )
    ext = _BANNER_EXTENSIONS[content_type]
    banner_dir = APP_ROOT / "frontend" / "public" / "uploads" / "banners"
    banner_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{settings.current_user_id}_{uuid.uuid4().hex[:12]}.{ext}"
    (banner_dir / filename).write_bytes(content)

    user = _get_user_or_404(db, settings.current_user_id)
    user.banner_url = f"/uploads/banners/{filename}"
    db.commit()
    db.refresh(user)
    profile = db.get(UserProfile, settings.current_user_id)
    return _build_user_response(user, profile)


@router.get(
    "/@me/custom-status",
    response_model=CustomStatusResponse,
    summary="Get the current user's custom status",
    description="Returns the custom status text, emoji, and expiry for the signed-in user. Returns empty fields if no status is set.",
    response_description="The custom status row.",
    responses={200: {"description": "Custom status (may have null fields if not set)."}},
)
def get_custom_status(db: Session = DbSession) -> CustomStatusResponse:
    from app.config import settings

    row = db.get(CustomStatus, settings.current_user_id)
    if row is None:
        return CustomStatusResponse()
    return CustomStatusResponse(text=row.text, emoji=row.emoji, expires_at=row.expires_at)


@router.put(
    "/@me/custom-status",
    response_model=CustomStatusResponse,
    summary="Set or clear the current user's custom status",
    description=(
        "Upserts the `custom_status` row for the signed-in user. "
        "Pass `text=null` (and omit or null `emoji`) to clear the status entirely."
    ),
    response_description="The saved custom status.",
    responses={200: {"description": "Custom status saved."}},
)
def put_custom_status(payload: CustomStatusUpdate, db: Session = DbSession) -> CustomStatusResponse:
    from app.config import settings

    row = db.get(CustomStatus, settings.current_user_id)
    if row is None:
        row = CustomStatus(user_id=settings.current_user_id)
        db.add(row)
    row.text = payload.text
    row.emoji = payload.emoji
    row.expires_at = payload.expires_at
    db.commit()
    db.refresh(row)
    return CustomStatusResponse(text=row.text, emoji=row.emoji, expires_at=row.expires_at)
