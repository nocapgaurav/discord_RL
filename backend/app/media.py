"""Local media storage for uploaded attachments and server icons.

Files are written under ``backend/uploads/`` (``settings.uploads_dir``) and
served by a ``StaticFiles`` mount at ``/api/media`` (so the frontend's ``/api``
rewrite proxies them). No CDN.

``MEDIA_DIR`` is an alias of ``settings.uploads_dir`` so callers that import
this constant automatically resolve to the Docker-volume-backed path.
"""

from __future__ import annotations

from app.config import settings

# Canonical upload directory — matches the StaticFiles mount in main.py.
MEDIA_DIR = settings.uploads_dir
MEDIA_URL_PREFIX = "/api/media"

# Public URL path for a stored file (what the frontend requests).
def media_url(filename: str) -> str:
    return f"{MEDIA_URL_PREFIX}/{filename}"


MEDIA_DIR.mkdir(parents=True, exist_ok=True)
