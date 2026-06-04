/** Shared types for the User Settings modal and its per-section content modules. */

export interface User {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  banner_url: string | null;
  banner_color: string | null;
  bio: string | null;
  pronouns: string | null;
  email?: string | null;
  password?: string | null;
  phone?: string | null;
  status: string;
  show_legacy_badge: boolean;
  server_tag_guild_id: number | null;
}

export interface UserSettings {
  user_id: number;
  theme: string;
  app_icon: string;
  sync_theme_across_devices: number;
  apply_theme_to_profiles: number;
  // Messages
  render_media_links: number;
  render_media_uploads: number;
  show_embeds: number;
  show_reactions: number;
  spoiler_reveal_mode: string;
  threads_split_view: number;
  show_user_avatars: number;
  // Chat Box
  composer_preview_syntax: number;
  emoticons_to_emoji: number;
  stickers_in_autocomplete: number;
  show_send_button: number;
  // Search
  dm_search_scope: string;
  // Streamer Mode
  streamer_mode_enabled: number;
  sm_hide_personal_info: number;
  sm_hide_invite_links: number;
  sm_disable_sounds: number;
  sm_disable_notifications: number;
  // Notifications
  desktop_notifications: number;
  unread_red_badge: number;
  // Accessibility — Text Readability
  underline_links: number;
  display_name_styles: number;
  chat_font_size: number;
  // Accessibility — Visual Density
  ui_density: string;
  chat_display: string;
  message_group_spacing: number;
  // Accessibility — Colour & Contrast
  saturation: number;
  saturation_custom_colours: number;
  high_contrast: number;
  role_colours: string;
  onoff_indicators: number;
  // Accessibility — Reduced Motion (persisted; effects out of current scope)
  reduced_motion: number;
  sync_reduced_motion: number;
  play_gifs: number;
  play_animated_emojis: number;
  sticker_animations: string;
  // Accessibility — Audio & Screen Reader (persisted; effects out of current scope)
  tts_rate: number;
  show_image_descriptions: number;
  legacy_chat_input: number;
  // Long-tail JSON bag (Content & Social sensitive-media filters, etc.)
  preferences: Record<string, unknown>;
}

export type SubSection =
  | "account-info"
  | "password-security"
  | "account-standing"
  | "family-centre";

export type AppearanceSubSection =
  | "theme"
  | "app-icon"
  | "messages"
  | "chat-box"
  | "search"
  | "streamer-mode";

export type SettingsSection =
  | "account"
  | "profile"
  | "content-social"
  | "data-privacy"
  | "authorized-apps"
  | "connections"
  | "notifications"
  | "nitro"
  | "server-boost"
  | "subscriptions"
  | "gift-inventory"
  | "billing"
  | "appearance"
  | "accessibility"
  | "voice-video"
  | "text-images"
  | "keybinds"
  | "language"
  | "streamer-mode"
  | "advanced"
  | "activity-privacy"
  | "developer";

export const SECTION_LABELS: Record<SettingsSection, string> = {
  account: "Account",
  profile: "Profiles",
  "content-social": "Content & Social",
  "data-privacy": "Data & Privacy",
  "authorized-apps": "Authorised Apps",
  connections: "Connections",
  notifications: "Notifications",
  nitro: "Nitro",
  "server-boost": "Server Boost",
  subscriptions: "Subscriptions",
  "gift-inventory": "Gift Inventory",
  billing: "Billing",
  appearance: "Appearance",
  accessibility: "Accessibility",
  "voice-video": "Voice & Video",
  "text-images": "Text & Images",
  keybinds: "Keybinds",
  language: "Language & Time",
  "streamer-mode": "Streamer Mode",
  advanced: "Advanced",
  "activity-privacy": "Activity Privacy",
  developer: "Developer",
};
