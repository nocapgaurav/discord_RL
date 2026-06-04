"""Guild-scoped expression endpoints: emojis, stickers, soundboard sounds.

All endpoints are read-only stubs for now — they back the static UI in the
Server Settings → Emoji / Stickers / Soundboard tabs. Upload / edit / delete
will follow once the UI exits the placeholder state.

Each row's `uploader_id` is resolved to a compact `ExpressionUploader` blob
(username + avatar + display_name) so the frontend can render the avatar + name
column without an extra round-trip per uploader.
"""

from __future__ import annotations

import re
import uuid
from typing import Iterable, List, Sequence, TypeVar

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import DbSession, require_guild_permission
from app.config import APP_ROOT, settings
from app.models.expressions import CustomEmoji, SoundboardSound, Sticker
from app.models.servers import Server
from app.models.users import User
from app.schemas.common import ErrorResponse
from app.schemas.expressions import (
    EmojiCreate,
    EmojiResponse,
    EmojiUpdate,
    ExpressionUploader,
    SoundboardSoundResponse,
    StickerResponse,
    StickerUpdate,
)

router = APIRouter(tags=["Expressions"])

# Emoji upload constants. Mirrors the avatar / guild-icon pattern: files land in
# `frontend/public/uploads/emojis/` so Next.js serves them as static assets and
# `next/image` can optimize them (the `/api/media/...` round-trip is fragile
# under the dev rewrite).
_ALLOWED_EMOJI_MIME: frozenset[str] = frozenset(
    {"image/jpeg", "image/png", "image/gif", "image/webp", "image/apng"}
)
_EMOJI_EXTENSIONS: dict[str, str] = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/gif": "gif",
    "image/webp": "webp",
    "image/apng": "apng",
}
_EMOJI_MAX_BYTES: int = 8 * 1024 * 1024  # 8 MB

# Sticker upload constants. Discord stickers are tighter than emojis: APNG /
# JPG / PNG / GIF only, 512 KB cap.
_ALLOWED_STICKER_MIME: dict[str, str] = {
    "image/png": "png",
    "image/apng": "apng",
    "image/jpeg": "png",  # JPG is stored as a static PNG-class sticker
    "image/gif": "gif",
}
_STICKER_EXTENSIONS: dict[str, str] = {
    "image/png": "png",
    "image/apng": "apng",
    "image/jpeg": "jpg",
    "image/gif": "gif",
}
_STICKER_MAX_BYTES: int = 512 * 1024  # 512 KB

T = TypeVar("T", CustomEmoji, Sticker, SoundboardSound)


def _ensure_guild(db: Session, guild_id: int) -> None:
    if db.get(Server, guild_id) is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Guild not found."
        )


def _load_uploaders(
    db: Session, rows: Iterable[CustomEmoji | Sticker | SoundboardSound]
) -> dict[int, ExpressionUploader]:
    """Batch-load the User rows referenced by the row uploader_ids, returning a
    `user_id → ExpressionUploader` dict. Missing users (FK was SET NULL) silently
    drop out so the caller renders `null` for the uploader."""
    ids = {r.uploader_id for r in rows if r.uploader_id is not None}
    if not ids:
        return {}
    users: Sequence[User] = (
        db.execute(select(User).where(User.user_id.in_(ids))).scalars().all()
    )
    return {
        u.user_id: ExpressionUploader(
            user_id=u.user_id,
            username=u.username,
            display_name=u.display_name,
            avatar_url=u.avatar_url,
        )
        for u in users
    }


@router.get(
    "/guilds/{guild_id}/emojis",
    response_model=List[EmojiResponse],
    summary="List a guild's custom emojis",
    description=(
        "**Business Context:** Backs the Server Settings → Emoji tab. Returns "
        "every `custom_emojis` row whose `server_id` matches the path id, "
        "ordered by upload time (newest first). Each row inlines the uploader's "
        "compact profile (username + avatar).\n\n"
        "**Filtering:** None — call returns the full set. The Discord upstream "
        "limits a guild to 50 custom emoji slots; this clone does not enforce a "
        "cap.\n\n"
        "**Side Effects:** None."
    ),
    response_description="Array of emoji objects (may be empty).",
    responses={
        200: {"description": "OK."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
    },
)
def list_guild_emojis(guild_id: int, db: Session = DbSession) -> List[EmojiResponse]:
    _ensure_guild(db, guild_id)
    rows: Sequence[CustomEmoji] = db.execute(
        select(CustomEmoji)
        .where(CustomEmoji.server_id == guild_id)
        .order_by(CustomEmoji.created_at.desc(), CustomEmoji.emoji_id.desc())
    ).scalars().all()
    uploaders = _load_uploaders(db, rows)
    return [
        EmojiResponse.model_validate(e).model_copy(
            update={"uploader": uploaders.get(e.uploader_id) if e.uploader_id else None}
        )
        for e in rows
    ]


@router.post(
    "/guilds/{guild_id}/emojis",
    response_model=EmojiResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a custom emoji to a guild",
    description=(
        "**Business Context:** Creates a new `custom_emojis` row for the guild. "
        "The caller pre-uploads the cropped image to `/api/uploads/images` and "
        "passes the returned URL here, plus the chosen shortcode.\n\n"
        "**Filtering:** None.\n\n"
        "**Side Effects:** Inserts one row. `uploader_id` is set to the "
        "current user, `is_animated` is inferred from the URL extension."
    ),
    response_description="The newly-created emoji with its uploader resolved.",
    responses={
        201: {"description": "Created."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
        409: {"description": "An emoji with that name already exists in the guild.", "model": ErrorResponse},
        422: {"description": "Invalid body.", "model": ErrorResponse},
    },
)
def create_guild_emoji(
    guild_id: int,
    payload: EmojiCreate,
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("manage_expressions")),
) -> EmojiResponse:
    _ensure_guild(db, guild_id)
    # Discord's unique-name-per-server check.
    existing = db.execute(
        select(CustomEmoji)
        .where(CustomEmoji.server_id == guild_id, CustomEmoji.name == payload.name)
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Emoji named '{payload.name}' already exists in this guild.",
        )
    is_animated = 1 if payload.image_url.lower().endswith((".gif", ".apng")) else 0
    emoji = CustomEmoji(
        server_id=guild_id,
        name=payload.name,
        image_url=payload.image_url,
        is_animated=is_animated,
        uploader_id=settings.current_user_id,
        available=1,
    )
    db.add(emoji)
    db.commit()
    db.refresh(emoji)
    uploaders = _load_uploaders(db, [emoji])
    return EmojiResponse.model_validate(emoji).model_copy(
        update={"uploader": uploaders.get(emoji.uploader_id) if emoji.uploader_id else None}
    )


@router.post(
    "/guilds/{guild_id}/emojis/upload",
    response_model=EmojiResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload + create a custom emoji in one round-trip",
    description=(
        "**Business Context:** Backs the Server Settings → Emoji → Upload Emoji "
        "flow. Accepts the cropped image file plus the chosen shortcode in a single "
        "multipart request; writes the file under `frontend/public/uploads/emojis/` "
        "(served as a static asset by Next.js) and creates the `custom_emojis` row in "
        "the same transaction.\n\n"
        "**Validation:** content type must be JPEG / PNG / GIF / WebP / APNG; payload "
        "≤ 8 MB; `name` is 2–32 chars, letters / digits / underscores only.\n\n"
        "**Side Effects:** Writes a `g{guild_id}_{slug(name)}_{uuid12}.{ext}` file "
        "to disk and inserts one row. `uploader_id` is set to the current user, "
        "`is_animated` is inferred from the MIME (GIF / APNG → 1)."
    ),
    response_description="The newly-created emoji with its uploader resolved.",
    responses={
        201: {"description": "Created."},
        400: {"description": "Unsupported file type or file too large.", "model": ErrorResponse},
        404: {"description": "Guild not found.", "model": ErrorResponse},
        409: {"description": "An emoji with that name already exists in the guild.", "model": ErrorResponse},
        422: {"description": "Invalid form (e.g. name length).", "model": ErrorResponse},
    },
)
def upload_guild_emoji(
    guild_id: int,
    file: UploadFile = File(
        ...,
        description="Image file (JPEG, PNG, GIF, WebP, APNG). Maximum 8 MB.",
    ),
    name: str = Form(
        ...,
        min_length=2,
        max_length=32,
        description="Emoji shortcode (no surrounding colons). 2–32 chars.",
    ),
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("manage_expressions")),
) -> EmojiResponse:
    _ensure_guild(db, guild_id)

    content_type = (file.content_type or "").split(";")[0].strip().lower()
    if content_type not in _ALLOWED_EMOJI_MIME:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{content_type}'. Allowed: JPEG, PNG, GIF, WebP, APNG.",
        )

    content = file.file.read()
    if len(content) > _EMOJI_MAX_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File too large ({len(content) // 1024} KB). Maximum size is 8 MB.",
        )

    # Discord's unique-name-per-server check (same as the JSON-body POST).
    existing = db.execute(
        select(CustomEmoji)
        .where(CustomEmoji.server_id == guild_id, CustomEmoji.name == name)
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Emoji named '{name}' already exists in this guild.",
        )

    ext = _EMOJI_EXTENSIONS[content_type]
    slug = re.sub(r"[^A-Za-z0-9_]", "_", name).strip("_") or "emoji"
    emoji_dir = APP_ROOT / "frontend" / "public" / "uploads" / "emojis"
    emoji_dir.mkdir(parents=True, exist_ok=True)
    filename = f"g{guild_id}_{slug}_{uuid.uuid4().hex[:12]}.{ext}"
    (emoji_dir / filename).write_bytes(content)

    is_animated = 1 if content_type in ("image/gif", "image/apng") else 0
    emoji = CustomEmoji(
        server_id=guild_id,
        name=name,
        image_url=f"/uploads/emojis/{filename}",
        is_animated=is_animated,
        uploader_id=settings.current_user_id,
        available=1,
    )
    db.add(emoji)
    db.commit()
    db.refresh(emoji)
    uploaders = _load_uploaders(db, [emoji])
    return EmojiResponse.model_validate(emoji).model_copy(
        update={"uploader": uploaders.get(emoji.uploader_id) if emoji.uploader_id else None}
    )


@router.patch(
    "/guilds/{guild_id}/emojis/{emoji_id}",
    response_model=EmojiResponse,
    summary="Update a guild's custom emoji",
    description=(
        "**Business Context:** Backs the Server Settings → Emoji → Edit dialog. "
        "Allows renaming the emoji and / or replacing its image with a previously "
        "uploaded asset URL (from `POST /api/uploads/images`).\n\n"
        "**Filtering:** Only the fields the client includes are applied. The image "
        "is replaced wholesale — there is no server-side image transform; clients "
        "submit an already-cropped asset.\n\n"
        "**Side Effects:** Updates `custom_emojis` row and refreshes `updated_at` "
        "(via the row's `onupdate` server default). No cascade."
    ),
    response_description="The updated emoji with its uploader resolved.",
    responses={
        200: {"description": "Updated."},
        404: {"description": "Guild or emoji not found.", "model": ErrorResponse},
        409: {
            "description": "Another emoji in this guild already uses that name.",
            "model": ErrorResponse,
        },
        422: {"description": "Invalid body (e.g. name length).", "model": ErrorResponse},
    },
)
def patch_guild_emoji(
    guild_id: int,
    emoji_id: int,
    payload: EmojiUpdate,
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("manage_expressions")),
) -> EmojiResponse:
    _ensure_guild(db, guild_id)
    emoji = db.get(CustomEmoji, emoji_id)
    if emoji is None or emoji.server_id != guild_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Emoji not found."
        )

    updates = payload.model_dump(exclude_unset=True)

    # Enforce Discord's unique-name-per-server rule before committing — a bare
    # commit would otherwise surface the UNIQUE(server_id, name) violation as an
    # unhandled IntegrityError (HTTP 500) instead of a 409.
    new_name = updates.get("name")
    if new_name is not None and new_name != emoji.name:
        conflict = db.execute(
            select(CustomEmoji).where(
                CustomEmoji.server_id == guild_id,
                CustomEmoji.name == new_name,
                CustomEmoji.emoji_id != emoji_id,
            )
        ).scalar_one_or_none()
        if conflict is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Emoji named '{new_name}' already exists in this guild.",
            )

    for field, value in updates.items():
        setattr(emoji, field, value)
    db.commit()
    db.refresh(emoji)
    uploaders = _load_uploaders(db, [emoji])
    return EmojiResponse.model_validate(emoji).model_copy(
        update={"uploader": uploaders.get(emoji.uploader_id) if emoji.uploader_id else None}
    )


@router.get(
    "/guilds/{guild_id}/stickers",
    response_model=List[StickerResponse],
    summary="List a guild's stickers",
    description=(
        "**Business Context:** Backs the Server Settings → Stickers tab. "
        "Returns every `stickers` row whose `server_id` matches the path id, "
        "ordered by `sort_value` ascending then upload time. Each row inlines "
        "the uploader's compact profile.\n\n"
        "**Filtering:** Only guild stickers (`server_id IS NOT NULL`). Pack "
        "stickers (`type='standard'`) are served elsewhere.\n\n"
        "**Side Effects:** None."
    ),
    response_description="Array of sticker objects (may be empty).",
    responses={
        200: {"description": "OK."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
    },
)
def list_guild_stickers(guild_id: int, db: Session = DbSession) -> List[StickerResponse]:
    _ensure_guild(db, guild_id)
    rows: Sequence[Sticker] = db.execute(
        select(Sticker)
        .where(Sticker.server_id == guild_id)
        .order_by(Sticker.sort_value, Sticker.created_at, Sticker.sticker_id)
    ).scalars().all()
    uploaders = _load_uploaders(db, rows)
    return [
        StickerResponse.model_validate(s).model_copy(
            update={"uploader": uploaders.get(s.uploader_id) if s.uploader_id else None}
        )
        for s in rows
    ]


@router.post(
    "/guilds/{guild_id}/stickers/upload",
    response_model=StickerResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload + create a guild sticker in one round-trip",
    description=(
        "**Business Context:** Backs the Server Settings → Stickers → Upload "
        "Sticker dialog. Accepts the image plus its metadata in a single "
        "multipart request, writes the file under "
        "`frontend/public/uploads/stickers/` (served statically by Next.js), and "
        "creates the `stickers` row.\n\n"
        "**Validation:** content type must be PNG / APNG / JPG / GIF; payload "
        "≤ 512 KB; `name` 2–30 chars; `tags` (the related emoji) is required; "
        "`description`, if provided, must be 2–100 chars.\n\n"
        "**Side Effects:** Writes one file + inserts one row. `uploader_id` is the "
        "current user, `type` is `guild`, `format_type` is inferred from the MIME."
    ),
    response_description="The newly-created sticker with its uploader resolved.",
    responses={
        201: {"description": "Created."},
        400: {"description": "Unsupported file type or file too large.", "model": ErrorResponse},
        404: {"description": "Guild not found.", "model": ErrorResponse},
        409: {"description": "A sticker with that name already exists in the guild.", "model": ErrorResponse},
        422: {"description": "Invalid form (e.g. name / description length).", "model": ErrorResponse},
    },
)
def upload_guild_sticker(
    guild_id: int,
    file: UploadFile = File(..., description="Sticker image (PNG, APNG, JPG, GIF). Maximum 512 KB."),
    name: str = Form(..., min_length=2, max_length=30, description="Sticker name. 2–30 chars."),
    tags: str = Form(..., min_length=1, max_length=200, description="Related emoji (unicode char). Required."),
    description: str | None = Form(
        default=None, description="Optional alt-text. If provided, 2–100 chars."
    ),
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("manage_expressions")),
) -> StickerResponse:
    _ensure_guild(db, guild_id)

    content_type = (file.content_type or "").split(";")[0].strip().lower()
    fmt = _ALLOWED_STICKER_MIME.get(content_type)
    if fmt is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{content_type}'. Allowed: PNG, APNG, JPG, GIF.",
        )

    content = file.file.read()
    if len(content) > _STICKER_MAX_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File too large ({len(content) // 1024} KB). Maximum size is 512 KB.",
        )

    clean_description = description.strip() if description else None
    if clean_description is not None and not (2 <= len(clean_description) <= 100):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Description must be between 2 and 100 characters when provided.",
        )

    existing = db.execute(
        select(Sticker).where(Sticker.server_id == guild_id, Sticker.name == name)
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Sticker named '{name}' already exists in this guild.",
        )

    ext = _STICKER_EXTENSIONS[content_type]
    slug = re.sub(r"[^A-Za-z0-9_]", "_", name).strip("_") or "sticker"
    sticker_dir = APP_ROOT / "frontend" / "public" / "uploads" / "stickers"
    sticker_dir.mkdir(parents=True, exist_ok=True)
    filename = f"g{guild_id}_{slug}_{uuid.uuid4().hex[:12]}.{ext}"
    (sticker_dir / filename).write_bytes(content)

    max_sort = db.execute(
        select(func.max(Sticker.sort_value)).where(Sticker.server_id == guild_id)
    ).scalar()
    sticker = Sticker(
        server_id=guild_id,
        name=name,
        description=clean_description,
        tags=tags,
        format_type=fmt,
        type="guild",
        asset_url=f"/uploads/stickers/{filename}",
        available=1,
        uploader_id=settings.current_user_id,
        sort_value=0 if max_sort is None else max_sort + 1,
    )
    db.add(sticker)
    db.commit()
    db.refresh(sticker)
    uploaders = _load_uploaders(db, [sticker])
    return StickerResponse.model_validate(sticker).model_copy(
        update={"uploader": uploaders.get(sticker.uploader_id) if sticker.uploader_id else None}
    )


@router.delete(
    "/guilds/{guild_id}/stickers/{sticker_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    response_model=None,
    summary="Delete a guild sticker",
    description=(
        "**Business Context:** Backs the Server Settings → Stickers → trash-button "
        "in each sticker tile. Removes the `stickers` row for the given id.\n\n"
        "**Side Effects:** Deletes one row from `stickers`. The underlying asset "
        "file on disk is left in place (mirrors the icon-DELETE pattern — the row "
        "is the source of truth and orphaned files are cheap to keep)."
    ),
    response_description="No content.",
    responses={
        204: {"description": "Sticker deleted."},
        404: {"description": "Guild or sticker not found.", "model": ErrorResponse},
    },
)
def delete_guild_sticker(
    guild_id: int,
    sticker_id: int,
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("manage_expressions")),
) -> None:
    _ensure_guild(db, guild_id)
    sticker = db.get(Sticker, sticker_id)
    if sticker is None or sticker.server_id != guild_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Sticker not found."
        )
    db.delete(sticker)
    db.commit()


@router.patch(
    "/guilds/{guild_id}/stickers/{sticker_id}",
    response_model=StickerResponse,
    summary="Update a guild sticker's metadata",
    description=(
        "**Business Context:** Backs the Server Settings → Stickers → Edit dialog. "
        "The uploaded file itself cannot be changed (Discord's editor shows "
        "\"File (This cannot be edited)\"); only `name`, `tags` (the related emoji) "
        "and `description` are editable.\n\n"
        "**Filtering:** Only the fields the client includes are applied "
        "(`exclude_unset`). A rename is checked against the guild's other stickers "
        "before commit.\n\n"
        "**Side Effects:** Updates the `stickers` row. The asset file is untouched."
    ),
    response_description="The updated sticker with its uploader resolved.",
    responses={
        200: {"description": "Updated."},
        404: {"description": "Guild or sticker not found.", "model": ErrorResponse},
        409: {
            "description": "Another sticker in this guild already uses that name.",
            "model": ErrorResponse,
        },
        422: {"description": "Invalid body (e.g. name / description length).", "model": ErrorResponse},
    },
)
def patch_guild_sticker(
    guild_id: int,
    sticker_id: int,
    payload: StickerUpdate,
    db: Session = DbSession,
    _g: Server = Depends(require_guild_permission("manage_expressions")),
) -> StickerResponse:
    _ensure_guild(db, guild_id)
    sticker = db.get(Sticker, sticker_id)
    if sticker is None or sticker.server_id != guild_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Sticker not found."
        )

    updates = payload.model_dump(exclude_unset=True)

    # Normalize / validate description: empty string clears it; otherwise 2–100.
    if "description" in updates:
        desc = (updates["description"] or "").strip()
        if desc and not (2 <= len(desc) <= 100):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Description must be between 2 and 100 characters when provided.",
            )
        updates["description"] = desc or None

    # Enforce unique-name-per-guild before committing — mirrors the upload guard
    # so a rename collision returns 409 instead of an unhandled 500.
    new_name = updates.get("name")
    if new_name is not None and new_name != sticker.name:
        conflict = db.execute(
            select(Sticker).where(
                Sticker.server_id == guild_id,
                Sticker.name == new_name,
                Sticker.sticker_id != sticker_id,
            )
        ).scalar_one_or_none()
        if conflict is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Sticker named '{new_name}' already exists in this guild.",
            )

    for field, value in updates.items():
        setattr(sticker, field, value)
    db.commit()
    db.refresh(sticker)
    uploaders = _load_uploaders(db, [sticker])
    return StickerResponse.model_validate(sticker).model_copy(
        update={"uploader": uploaders.get(sticker.uploader_id) if sticker.uploader_id else None}
    )


@router.get(
    "/guilds/{guild_id}/sounds",
    response_model=List[SoundboardSoundResponse],
    summary="List a guild's soundboard sounds",
    description=(
        "**Business Context:** Backs the Server Settings → Soundboard tab. "
        "Returns every `soundboard_sounds` row whose `server_id` matches the "
        "path id, ordered by upload time. Each row inlines the uploader's "
        "compact profile.\n\n"
        "**Filtering:** Only guild sounds. Built-in (global) sounds, if any, "
        "are returned via a separate endpoint.\n\n"
        "**Side Effects:** None."
    ),
    response_description="Array of sound objects (may be empty).",
    responses={
        200: {"description": "OK."},
        404: {"description": "Guild not found.", "model": ErrorResponse},
    },
)
def list_guild_sounds(guild_id: int, db: Session = DbSession) -> List[SoundboardSoundResponse]:
    _ensure_guild(db, guild_id)
    rows: Sequence[SoundboardSound] = db.execute(
        select(SoundboardSound)
        .where(SoundboardSound.server_id == guild_id)
        .order_by(SoundboardSound.created_at, SoundboardSound.sound_id)
    ).scalars().all()
    uploaders = _load_uploaders(db, rows)
    return [
        SoundboardSoundResponse.model_validate(s).model_copy(
            update={"uploader": uploaders.get(s.uploader_id) if s.uploader_id else None}
        )
        for s in rows
    ]
