"""Image-upload endpoint under ``/api``.

Stores uploaded images (e.g. guild icons) on disk under ``settings.uploads_dir``
and returns a relative URL served by the ``/api/media`` static mount. No auth
(single-user instance). The caller persists the returned URL on the relevant
resource (e.g. a guild's ``icon_url``) via that resource's update endpoint.
"""

from __future__ import annotations

import uuid
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, UploadFile, status
from pydantic import BaseModel, Field

from app.config import settings
from app.schemas.common import ErrorResponse

router = APIRouter(tags=["Uploads"])

# Allowed image content types → file extension written to disk.
_ALLOWED_TYPES: dict[str, str] = {
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/gif": ".gif",
    "image/webp": ".webp",
}
_MAX_BYTES = 10 * 1024 * 1024  # 10 MB


class UploadResponse(BaseModel):
    """Result of a successful image upload."""

    url: str = Field(
        ...,
        description="Relative URL of the stored image, served by the `/api/media` static mount.",
        examples=["/api/media/3f9a2c1e7b4d4e2a9c1f2a6b8e0d1c34.png"],
        min_length=1,
        max_length=256,
    )


@router.post(
    "/uploads/images",
    response_model=UploadResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload an image",
    description=(
        "Stores an uploaded image on the server and returns a relative URL that the "
        "client can persist on a resource (e.g. a guild's `icon_url`) and render.\n\n"
        "**Business Context:** Backs the *Change Server Icon* control in "
        "Server Settings → Server Profile.\n\n"
        "**Validation:** content type must be one of `image/png`, `image/jpeg`, "
        "`image/gif`, `image/webp`; the payload must be ≤ 10 MB.\n\n"
        "**Side Effects:** Writes a UUID-named file to the uploads directory. Does "
        "NOT mutate any database row — the caller persists the returned URL via the "
        "relevant resource's update endpoint."
    ),
    response_description="The stored image's relative URL.",
    responses={
        201: {"description": "Image stored; URL returned."},
        400: {"description": "Unsupported image type.", "model": ErrorResponse},
        413: {"description": "File exceeds the 10 MB limit.", "model": ErrorResponse},
        422: {"description": "Missing or invalid file part.", "model": ErrorResponse},
    },
)
async def upload_image(
    file: UploadFile = File(
        ...,
        description="The image file to store (PNG, JPEG, GIF, or WebP; ≤ 10 MB).",
    ),
) -> UploadResponse:
    extension = _ALLOWED_TYPES.get((file.content_type or "").lower())
    if extension is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported image type: {file.content_type!r}. Allowed: PNG, JPEG, GIF, WebP.",
        )

    data = await file.read()
    if len(data) > _MAX_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Image exceeds the 10 MB upload limit.",
        )

    uploads_dir: Path = settings.uploads_dir
    uploads_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4().hex}{extension}"
    (uploads_dir / filename).write_bytes(data)

    return UploadResponse(url=f"{settings.api_prefix}/media/{filename}")
