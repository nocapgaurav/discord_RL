"""Response schemas for guild-scoped expressions: emojis, stickers, soundboard sounds."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field, field_validator

from app.schemas.common import OrmModel


class ExpressionUploader(BaseModel):
    """Compact uploader profile inlined on expression rows so the UI can show
    avatar + username without an extra round-trip."""

    user_id: int = Field(..., description="Uploader's user id.", examples=[1])
    username: str = Field(..., description="Uploader's username (no leading `@`).", examples=["naverdo"])
    display_name: Optional[str] = Field(
        default=None, description="Optional display name override.", examples=["Navi"]
    )
    avatar_url: Optional[str] = Field(
        default=None,
        description="Avatar URL — null when the user hasn't uploaded one.",
        examples=["/images/avatars/navi.png"],
    )


class EmojiResponse(OrmModel):
    """One custom emoji belonging to a guild."""

    emoji_id: int = Field(..., description="Primary key.", examples=[1])
    server_id: int = Field(..., description="Guild this emoji belongs to.", examples=[1])
    name: str = Field(..., description="Emoji shortcode (no surrounding colons).", examples=["party_blob"])
    image_url: str = Field(..., description="Static asset path under /images/emojis or an uploaded /api/media/* url.", examples=["/images/emojis/party_blob.gif"])
    is_animated: int = Field(..., ge=0, le=1, description="1 for animated (apng / gif), 0 for static.", examples=[0])
    uploader_id: Optional[int] = Field(default=None, description="User who uploaded this emoji; null if the uploader has been deleted.", examples=[1])
    uploader: Optional[ExpressionUploader] = Field(
        default=None,
        description="Resolved uploader profile (username + avatar). Null when the uploader user is missing.",
    )
    available: int = Field(..., ge=0, le=1, description="1 if the emoji is currently usable; 0 if hidden / disabled.", examples=[1])
    created_at: datetime = Field(..., description="When this emoji was uploaded (UTC).")


class EmojiCreate(BaseModel):
    """Body for `POST /api/guilds/{guild_id}/emojis`.

    Both fields are required — the `image_url` must already exist (typically a
    `/api/media/<uuid>.<ext>` path the caller obtained from
    `POST /api/uploads/images` after cropping).
    """

    name: str = Field(
        ...,
        min_length=2,
        max_length=32,
        description="Shortcode (no surrounding colons). Discord limits emoji names to 2–32 chars.",
        examples=["copium"],
    )
    image_url: str = Field(
        ...,
        min_length=1,
        max_length=512,
        description="Asset URL — typically the `/api/media/<uuid>.<ext>` returned by /api/uploads/images.",
        examples=["/api/media/9c4f8e7b-2d1a-4f6c-9a3b-8b8e4f5c1a2d.png"],
    )


class EmojiUpdate(BaseModel):
    """Body for `PATCH /api/guilds/{guild_id}/emojis/{emoji_id}`.

    Both fields are optional — only fields the client includes are applied
    (Pydantic's `exclude_unset` plumbing on the server side honors this).
    """

    name: Optional[str] = Field(
        default=None,
        min_length=2,
        max_length=32,
        description="New shortcode (no surrounding colons). Discord limits emoji names to 2–32 chars.",
        examples=["copium"],
    )
    image_url: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=512,
        description=(
            "New asset URL (typically a `/api/media/<uuid>.<ext>` path returned "
            "by the `/api/uploads/images` endpoint after re-uploading a cropped image)."
        ),
        examples=["/api/media/9c4f8e7b-2d1a-4f6c-9a3b-8b8e4f5c1a2d.png"],
    )


class StickerResponse(OrmModel):
    """One sticker belonging to a guild (or a global pack)."""

    sticker_id: int = Field(..., description="Primary key.", examples=[1])
    server_id: Optional[int] = Field(default=None, description="Guild this sticker belongs to; null for standard pack stickers.", examples=[1])
    pack_id: Optional[int] = Field(default=None, description="Parent sticker pack, if any.", examples=[None])
    name: str = Field(..., description="Sticker display name.", examples=["tada"])
    description: Optional[str] = Field(default=None, description="Short description shown in the picker.")
    tags: Optional[str] = Field(default=None, description="Comma-separated search tags (Discord's `tags` field).", examples=["party,celebrate"])
    format_type: str = Field(..., description="Asset encoding.", examples=["png"])
    type: str = Field(..., description="`standard` (Discord pack) or `guild` (server upload).", examples=["guild"])
    asset_url: str = Field(..., description="Static asset path.", examples=["/stickers/818596923887583302.png"])
    available: int = Field(..., ge=0, le=1, description="1 if usable; 0 if the upload is disabled.", examples=[1])
    uploader_id: Optional[int] = Field(default=None, description="User who uploaded this sticker; null if deleted.", examples=[1])
    uploader: Optional[ExpressionUploader] = Field(
        default=None,
        description="Resolved uploader profile (username + avatar). Null when the uploader user is missing.",
    )
    created_at: datetime = Field(..., description="When the sticker was uploaded (UTC).")


class StickerUpdate(BaseModel):
    """Body for `PATCH /api/guilds/{guild_id}/stickers/{sticker_id}`.

    The file itself cannot be changed (mirrors Discord's "File (This cannot be
    edited)" sticker editor) — only `name`, `tags` (the related emoji), and
    `description` are editable. All fields are optional; only those the client
    includes are applied (`exclude_unset`).
    """

    name: Optional[str] = Field(
        default=None,
        min_length=2,
        max_length=30,
        description="New sticker name. 2–30 chars.",
        examples=["tada"],
    )
    tags: Optional[str] = Field(
        default=None,
        min_length=1,
        max_length=200,
        description="Related emoji (the sticker's `tags` field).",
        examples=[":tada:"],
    )
    description: Optional[str] = Field(
        default=None,
        min_length=2,
        max_length=100,
        description=(
            "Optional alt-text. When non-empty, must be 2–100 chars. "
            "Pass an empty string to clear an existing description."
        ),
        examples=["A celebratory party popper."],
    )

    @field_validator("description", mode="before")
    @classmethod
    def allow_empty_description(cls, v: object) -> object:
        """Allow the empty string as a special 'clear' sentinel.

        Pydantic's ``min_length=2`` on an ``Optional[str]`` field would otherwise
        reject ``""`` with a validation error.  An empty string is a valid client
        instruction to clear an existing description, so we convert it to ``None``
        before the length check fires.
        """
        if v == "":
            return None
        return v


class SoundboardSoundResponse(OrmModel):
    """One soundboard sound belonging to a guild."""

    sound_id: int = Field(..., description="Primary key.", examples=[1])
    server_id: Optional[int] = Field(default=None, description="Guild this sound belongs to; null for built-ins.", examples=[1])
    name: str = Field(..., description="Sound display name.", examples=["tada"])
    sound_url: str = Field(..., description="Static asset path of the audio file.", examples=["/sounds/tada.mp3"])
    volume: float = Field(..., ge=0.0, le=1.0, description="Default playback volume.", examples=[1.0])
    emoji: Optional[str] = Field(default=None, description="Unicode emoji shown alongside the sound.", examples=["🎉"])
    custom_emoji_id: Optional[int] = Field(default=None, description="Custom emoji id shown alongside, if any.", examples=[None])
    available: int = Field(..., ge=0, le=1, description="1 if usable; 0 if disabled.", examples=[1])
    uploader_id: Optional[int] = Field(default=None, description="User who uploaded this sound; null if deleted.", examples=[1])
    uploader: Optional[ExpressionUploader] = Field(
        default=None,
        description="Resolved uploader profile (username + avatar). Null when the uploader user is missing.",
    )
    created_at: datetime = Field(..., description="When the sound was uploaded (UTC).")
