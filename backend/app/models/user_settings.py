"""User-settings ORM model (single wide table)."""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, Text, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class UserSettings(Base):
    """Every per-user preference toggle.  1:1 with :class:`User`.

    Schema covers the scope-doc / screenshot inventory: appearance, messages, chat
    box, search defaults, streamer mode, notifications, email opt-ins, privacy.
    Long-tail bag in ``preferences`` JSON (TEXT in SQLite).
    """

    __tablename__ = "user_settings"

    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.user_id", ondelete="CASCADE"), primary_key=True
    )

    # ── Appearance ─────────────────────────────────────────────────────────────
    theme: Mapped[str] = mapped_column(String(16), nullable=False, server_default=text("'dark'"))
    color_theme: Mapped[Optional[str]] = mapped_column(String(32))
    app_icon: Mapped[str] = mapped_column(String(32), nullable=False, server_default=text("'blurple'"))
    sync_theme_across_devices: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    apply_theme_to_profiles: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))

    # ── Messages ───────────────────────────────────────────────────────────────
    render_media_links: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    render_media_uploads: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    show_embeds: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    show_reactions: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    spoiler_reveal_mode: Mapped[str] = mapped_column(
        String(24), nullable=False, server_default=text("'on_click'")
    )
    threads_split_view: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    show_user_avatars: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))

    # ── Chat box ───────────────────────────────────────────────────────────────
    composer_preview_syntax: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    emoticons_to_emoji: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    stickers_in_autocomplete: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    show_send_button: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))

    # ── Search ─────────────────────────────────────────────────────────────────
    dm_search_scope: Mapped[str] = mapped_column(
        String(16), nullable=False, server_default=text("'current'")
    )

    # ── Streamer mode ──────────────────────────────────────────────────────────
    streamer_mode_enabled: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    sm_hide_personal_info: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    sm_hide_invite_links: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    sm_disable_sounds: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    sm_disable_notifications: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))

    # ── Accessibility ──────────────────────────────────────────────────────────
    underline_links: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    display_name_styles: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    ui_density: Mapped[str] = mapped_column(String(16), nullable=False, server_default=text("'default'"))
    chat_display: Mapped[str] = mapped_column(String(16), nullable=False, server_default=text("'default'"))
    message_group_spacing: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("16"))
    chat_font_size: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("16"))
    # Colour & Contrast
    saturation: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("100"))
    saturation_custom_colours: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    high_contrast: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    role_colours: Mapped[str] = mapped_column(String(16), nullable=False, server_default=text("'names'"))
    onoff_indicators: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    # Reduced Motion
    reduced_motion: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    sync_reduced_motion: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    play_gifs: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    play_animated_emojis: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    sticker_animations: Mapped[str] = mapped_column(String(16), nullable=False, server_default=text("'always'"))
    # Audio & Screen Reader
    tts_rate: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("5"))
    show_image_descriptions: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    legacy_chat_input: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))

    # ── Notifications ──────────────────────────────────────────────────────────
    desktop_notifications: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    notif_sound_messages: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    notif_sound_current_ch: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    notif_sound_call: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    unread_red_badge: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))

    # ── Email preferences ──────────────────────────────────────────────────────
    email_communication: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    email_social: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    email_announcements: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    email_tips: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))
    email_recommendations: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("0"))

    # ── Privacy / data ─────────────────────────────────────────────────────────
    privacy_improve_discord: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    privacy_sponsored_activity: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    privacy_sponsored_3p: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    privacy_personalize: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))
    privacy_voice_recording: Mapped[int] = mapped_column(Integer, nullable=False, server_default=text("1"))

    # ── Long-tail bag ──────────────────────────────────────────────────────────
    preferences: Mapped[Optional[str]] = mapped_column(Text)

    # ── Server rail arrangement ────────────────────────────────────────────────
    # JSON-encoded ordered list mirroring Discord's `guild_folders` shape — see
    # docs/DATABASE_SCHEMA.md. Null = first-ever read; the GET handler
    # lazy-initialises it to one entry per joined guild.
    guild_folders: Mapped[Optional[str]] = mapped_column(Text)

    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        nullable=False,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
        server_default=text("CURRENT_TIMESTAMP"),
    )

    __table_args__ = (
        CheckConstraint(
            "theme IN ('dark','light','ash','onyx','system')", name="user_settings_theme_check"
        ),
        CheckConstraint(
            "spoiler_reveal_mode IN ('on_click','always','moderated_servers')",
            name="user_settings_spoiler_check",
        ),
        CheckConstraint(
            "dm_search_scope IN ('current','all')", name="user_settings_dm_search_check"
        ),
        CheckConstraint(
            "chat_font_size BETWEEN 12 AND 24", name="user_settings_chat_font_size_check"
        ),
    )
