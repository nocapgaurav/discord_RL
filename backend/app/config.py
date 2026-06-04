"""Application settings for the backend template."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings

APP_ROOT = Path(__file__).resolve().parents[2]
APP_CONFIG_PATH = APP_ROOT / "app.config"


def _load_app_config() -> dict[Any, Any]:
    """Load app.config JSON file."""
    try:
        data: dict[Any, Any] = json.loads(APP_CONFIG_PATH.read_text())
        return data
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def _default_project_name() -> str:
    try:
        data = json.loads(APP_CONFIG_PATH.read_text())
    except (FileNotFoundError, json.JSONDecodeError):
        return "Rl_Discord"
    return data.get("project_name", "Rl_Discord") or "Rl_Discord"


def _default_current_date() -> str:
    """Get current_date from app.config. Empty string means use real system time."""
    data = _load_app_config()
    return data.get("current_date", "") or ""


def _default_auth_enabled() -> bool:
    """Get auth_enabled from app.config. Defaults to True if not set."""
    data = _load_app_config()
    return bool(data.get("auth_enabled", True))


def _default_auth_keys() -> set[str]:
    """Get auth_keys from app.config. Returns empty set if not set."""
    data = _load_app_config()
    keys = data.get("auth_keys", [])
    return set(keys) if isinstance(keys, list) else set()


class Settings(BaseSettings):
    """Runtime configuration loaded from environment variables."""

    project_name: str = Field(default_factory=_default_project_name, description="Base app title.")
    api_prefix: str = Field(default="/api", description="Shared API prefix.")
    database_path: Path = Field(
        default_factory=lambda: APP_ROOT / "backend" / "data" / "data.db",
        description="Absolute path to the SQLite database file.",
    )
    uploads_dir: Path = Field(
        default_factory=lambda: APP_ROOT / "backend" / "uploads",
        description="Directory for runtime user uploads (e.g. server icons), served under `/api/media`.",
        examples=[str(APP_ROOT / "backend" / "uploads")],
    )
    allow_origins: list[str] = Field(default_factory=lambda: ["*"], description="CORS origins.")

    # Basic Auth configuration for protected endpoints
    # Priority: ENV var > app.config > default (True)
    basic_auth_enabled: bool = Field(
        default_factory=_default_auth_enabled,
        validation_alias=AliasChoices("BASIC_AUTH_ENABLED", "RL_ENV_BASIC_AUTH_ENABLED"),
        description="Enable basic authentication for protected endpoints. Set in app.config or via env var.",
    )
    auth_key: str = Field(
        default="",
        validation_alias=AliasChoices("AUTH_KEY", "RL_ENV_AUTH_KEY"),
        description="Base64 encoded username:password to bypass basic auth prompt.",
    )
    auth_keys: set[str] = Field(
        default_factory=_default_auth_keys,
        description="Valid base64-encoded credentials loaded from app.config.",
    )

    # Date override: when set, datetime.utcnow() returns this frozen date (via datetime_override at startup).
    # Priority: RL_ENV_CURRENT_DATE env var > app.config current_date > real system time.
    current_date: str = Field(
        default_factory=_default_current_date,
        validation_alias=AliasChoices("CURRENT_DATE", "RL_ENV_CURRENT_DATE"),
        description="ISO date to freeze time to. Empty string = real system time.",
    )

    # Single-user instance: which row in `users` represents the signed-in user.
    # Used by /api/.../@me URL aliases. No real auth flow.
    current_user_id: int = Field(
        default=1,
        validation_alias=AliasChoices("CURRENT_USER_ID", "RL_ENV_CURRENT_USER_ID"),
        description="Signed-in user id (single-user instance). Resolves the @me URL alias.",
    )

    class Config:
        env_prefix = "RL_ENV_"
        case_sensitive = False
        populate_by_name = True  # Allow both alias and field name


@lru_cache
def get_settings() -> Settings:
    """Return memoized settings instance."""

    settings = Settings()
    database_dir = settings.database_path.parent
    database_dir.mkdir(parents=True, exist_ok=True)
    if not settings.database_path.exists():
        settings.database_path.touch()
    return settings


settings = get_settings()
