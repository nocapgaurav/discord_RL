"use client";

import useSWR from "swr";
import { fetcher } from "./fetcher";
import { USER_ENDPOINTS } from "@/api/endpoints";
import type { UserSettings } from "@/components/UserSettingsModal/types";

/**
 * Single source of truth for reading the signed-in user's settings.
 *
 * Every behavioural consumer (message renderer, composer, thread panel, …)
 * reads settings through this hook instead of calling
 * `useSWR(USER_ENDPOINTS.settings, fetcher)` directly. SWR dedupes on the shared
 * key so all consumers reuse one request, and `mutate(USER_ENDPOINTS.settings)`
 * from the settings modal revalidates them all at once.
 *
 * The returned `settings` is never `undefined`: while the request is in flight
 * (or if it fails) the backend column defaults are returned so callers can read
 * fields unconditionally (`settings.show_reactions === 1`).
 */
export const DEFAULT_USER_SETTINGS: UserSettings = {
  user_id: 0,
  theme: "dark",
  app_icon: "blurple",
  sync_theme_across_devices: 1,
  apply_theme_to_profiles: 0,
  // Messages
  render_media_links: 1,
  render_media_uploads: 1,
  show_embeds: 1,
  show_reactions: 1,
  spoiler_reveal_mode: "on_click",
  threads_split_view: 1,
  show_user_avatars: 1,
  // Chat Box
  composer_preview_syntax: 1,
  emoticons_to_emoji: 1,
  stickers_in_autocomplete: 0,
  show_send_button: 0,
  // Search
  dm_search_scope: "current",
  // Streamer Mode
  streamer_mode_enabled: 0,
  sm_hide_personal_info: 1,
  sm_hide_invite_links: 1,
  sm_disable_sounds: 1,
  sm_disable_notifications: 1,
  // Notifications
  desktop_notifications: 1,
  unread_red_badge: 1,
  // Accessibility — Text Readability
  underline_links: 0,
  display_name_styles: 1,
  chat_font_size: 16,
  // Accessibility — Visual Density
  ui_density: "default",
  chat_display: "default",
  message_group_spacing: 16,
  // Accessibility — Colour & Contrast
  saturation: 100,
  saturation_custom_colours: 1,
  high_contrast: 0,
  role_colours: "names",
  onoff_indicators: 0,
  // Accessibility — Reduced Motion
  reduced_motion: 0,
  sync_reduced_motion: 1,
  play_gifs: 1,
  play_animated_emojis: 1,
  sticker_animations: "always",
  // Accessibility — Audio & Screen Reader
  tts_rate: 5,
  show_image_descriptions: 0,
  legacy_chat_input: 0,
  preferences: {},
};

export function useUserSettings(): { settings: UserSettings; isLoading: boolean } {
  const { data, isLoading } = useSWR<UserSettings>(USER_ENDPOINTS.settings, fetcher);
  return { settings: data ?? DEFAULT_USER_SETTINGS, isLoading };
}
