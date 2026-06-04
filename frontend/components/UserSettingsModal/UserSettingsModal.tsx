"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { USER_ENDPOINTS } from "@/api/endpoints";
import {
  CloseIcon,
  AccountIcon,
  PrivacyIcon,
  NotificationsIcon,
  ConnectionsIcon,
  BillingIcon,
  NitroIcon,
  SubscriptionsIcon,
  GiftIcon,
  AppearanceIcon,
  AccessibilityIcon,
  VoiceIcon,
  VideoIcon,
  KeybindsIcon,
  LanguageIcon,
  LogoutIcon,
  SearchIcon,
  EditIcon,
} from "@/components/icons";
import Avatar from "@/components/common/Avatar";
import ProfileContent from "./ProfileContent";
import AccountContent from "./AccountContent";
import AppearanceContent from "./AppearanceContent";
import AccessibilityContent from "./AccessibilityContent";
import ContentSocialContent from "./ContentSocialContent";
import DataPrivacyContent from "./DataPrivacyContent";
import KeybindsContent from "./KeybindsContent";
import { SECTION_LABELS } from "./types";
import { matchingSections } from "./searchIndex";
import { SettingsFilterProvider } from "./settingsFilter";
import styles from "./UserSettingsModal.module.css";

/** Sections that have searchable content, in nav order — the filtered nav while searching. */
const SEARCH_NAV_ORDER: {
  id: SettingsSection;
  label: string;
  Icon: React.ComponentType<{ className?: string; width?: number; height?: number }>;
}[] = [
  { id: "account", label: "Account", Icon: AccountIcon },
  { id: "profile", label: "Profiles", Icon: EditIcon },
  { id: "content-social", label: "Content & Social", Icon: AccountIcon },
  { id: "data-privacy", label: "Data & Privacy", Icon: PrivacyIcon },
  { id: "appearance", label: "Appearance", Icon: AppearanceIcon },
  { id: "accessibility", label: "Accessibility", Icon: AccessibilityIcon },
  { id: "keybinds", label: "Keybinds", Icon: KeybindsIcon },
];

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
  // Accessibility
  underline_links: number;
  display_name_styles: number;
  ui_density: string;
  chat_display: string;
  message_group_spacing: number;
  saturation: number;
  saturation_custom_colours: number;
  high_contrast: number;
  role_colours: string;
  onoff_indicators: number;
  reduced_motion: number;
  sync_reduced_motion: number;
  play_gifs: number;
  play_animated_emojis: number;
  sticker_animations: string;
  tts_rate: number;
  show_image_descriptions: number;
  legacy_chat_input: number;
  // Notifications
  desktop_notifications: number;
  unread_red_badge: number;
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

export type AccessibilitySubSection =
  | "text-readability"
  | "visual-density"
  | "colour-contrast"
  | "reduced-motion"
  | "audio-screen";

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

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** Optional starting section. When provided, the modal jumps to this
   *  section every time `isOpen` flips from `false` to `true` — used by the
   *  mini-profile "Edit Profile" button to land directly on the Profiles
   *  tab instead of the default "account-info" sub-section. */
  initialSection?: SettingsSection;
  /** When `initialSection === "profile"`, which Profiles tab to open
   *  ("per-server" lands directly on Per-server Profiles). */
  initialProfileTab?: "main" | "per-server";
}

const ACCOUNT_SUB_SECTIONS: { id: SubSection; label: string }[] = [
  { id: "account-info", label: "Account Info" },
  { id: "password-security", label: "Password & Security" },
  { id: "account-standing", label: "Account Standing" },
  { id: "family-centre", label: "Family Center" },
];

const APPEARANCE_SUB_SECTIONS: { id: AppearanceSubSection; label: string }[] = [
  { id: "theme",          label: "Theme" },
  { id: "app-icon",       label: "App Icon" },
  { id: "messages",       label: "Messages" },
  { id: "chat-box",       label: "Chat Box" },
  { id: "search",         label: "Search" },
  { id: "streamer-mode",  label: "Streamer Mode" },
];

export type DataPrivacySubSection =
  | "uses-your-data"
  | "profile-privacy"
  | "request-your-data";

const DATA_PRIVACY_SUB_SECTIONS: { id: DataPrivacySubSection; label: string }[] = [
  { id: "uses-your-data",    label: "How Discord Uses Your Data" },
  { id: "profile-privacy",   label: "Profile Privacy" },
  { id: "request-your-data", label: "Request Your Data" },
];

const ACCESSIBILITY_SUB_SECTIONS: { id: AccessibilitySubSection; label: string }[] = [
  { id: "text-readability", label: "Text Readability" },
  { id: "visual-density",   label: "Visual Density" },
  { id: "colour-contrast",  label: "Colour & Contrast" },
  { id: "reduced-motion",   label: "Reduced Motion" },
  { id: "audio-screen",     label: "Audio & Screen Reader" },
];

export default function UserSettingsModal({ isOpen, onClose, initialSection, initialProfileTab }: Props) {
  const [activeSection, setActiveSection] = useState<SettingsSection>(
    initialSection ?? "account",
  );

  // When the modal re-opens with a specific `initialSection`, jump to it.
  // The persisted `activeSection` state would otherwise stick to whatever
  // section the user last viewed.
  useEffect(() => {
    if (isOpen && initialSection) {
      setActiveSection(initialSection);
    }
  }, [isOpen, initialSection]);
  const [activeSubSection, setActiveSubSection] = useState<SubSection>("account-info");
  const [activeAppearanceSubSection, setActiveAppearanceSubSection] = useState<AppearanceSubSection>("theme");
  const [activeDataPrivacySubSection, setActiveDataPrivacySubSection] = useState<DataPrivacySubSection>("uses-your-data");
  const [activeAccessibilitySubSection, setActiveAccessibilitySubSection] = useState<AccessibilitySubSection>("text-readability");
  const [searchQuery, setSearchQuery] = useState("");
  const contentScrollRef = React.useRef<HTMLDivElement>(null);
  const { data: user } = useSWR<User>(USER_ENDPOINTS.me, fetcher);

  const isSearching = searchQuery.trim().length > 0;
  const matchedSections = useMemo(() => matchingSections(searchQuery), [searchQuery]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    },
    [onClose]
  );

  useEffect(() => {
    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, handleKeyDown]);

  // While searching, keep the open section in sync with the filtered nav: if the
  // current section has no matches, jump to the first that does.
  useEffect(() => {
    if (!isSearching || matchedSections.size === 0) return;
    if (!matchedSections.has(activeSection)) {
      const first = SEARCH_NAV_ORDER.find((s) => matchedSections.has(s.id));
      if (first) setActiveSection(first.id);
    }
  }, [isSearching, matchedSections, activeSection]);

  if (!isOpen) return null;

  const displayName = user?.display_name ?? user?.username ?? "User";

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    // Escape clears the query first (don't let the modal-level Escape close it).
    if (e.key === "Escape" && isSearching) {
      e.preventDefault();
      e.stopPropagation();
      setSearchQuery("");
    }
  }

  function navBtn(
    id: SettingsSection,
    label: string,
    Icon: React.ComponentType<{ className?: string; width?: number; height?: number }>,
    disabled = false,
  ) {
    return (
      <button
        key={id}
        type="button"
        className={`${styles.navItem} ${activeSection === id ? styles.navItemActive : ""} ${disabled ? styles.navItemDisabled : ""}`}
        onClick={disabled ? undefined : () => setActiveSection(id)}
        // Use aria-disabled (not the native `disabled` attribute) so the row
        // still receives hover and shows the `not-allowed` cursor; the guarded
        // onClick + tabIndex keep it functionally inert.
        aria-disabled={disabled || undefined}
        tabIndex={disabled ? -1 : undefined}
        aria-pressed={disabled ? undefined : activeSection === id}
      >
        <Icon className={styles.navItemIcon} width={16} height={16} />
        <span>{label}</span>
      </button>
    );
  }

  return (
    <div className={styles.overlay} role="dialog" aria-modal="true" aria-label="User Settings">
      <div className={styles.modal}>

        {/* ── Left Navigation ── */}
        <nav className={styles.nav} aria-label="Settings navigation">

          {/* ── Sticky top: user header + search (never scrolls) ── */}
          <div className={styles.navSticky}>
            {/* User header */}
            <div className={styles.navHeader}>
              <button
                type="button"
                className={`${styles.navAvatarBox} ${activeSection === "profile" ? styles.navAvatarBoxActive : ""}`}
                onClick={() => setActiveSection("profile")}
                aria-pressed={activeSection === "profile"}
                aria-label="Edit Profiles"
              >
                <Avatar src={user?.avatar_url} alt={displayName} size={40} seed={user?.user_id ?? 0} />
                <div className={styles.navAvatarInfo}>
                  <div className={styles.navAvatarName}>{displayName}</div>
                  <div className={styles.navEditHint}>
                    <span>Edit Profiles</span>
                    <EditIcon width={11} height={11} />
                  </div>
                </div>
              </button>
            </div>

            {/* Search */}
            <div className={styles.navSearchWrap}>
              <div className={styles.navSearchInner}>
                <SearchIcon className={styles.navSearchIcon} width={14} height={14} />
                <input
                  className={styles.navSearchInput}
                  type="text"
                  placeholder="Search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  aria-label="Search settings"
                  autoComplete="off"
                />
              </div>
            </div>
          </div>

          {/* ── Scrollable nav items ── */}
          <div className={styles.navScrollable}>
            {isSearching ? (
              /* Filtered nav: only sections that contain a match (Discord-style). */
              matchedSections.size === 0 ? (
                <div className={styles.navNoMatches}>No results</div>
              ) : (
                SEARCH_NAV_ORDER.filter((s) => matchedSections.has(s.id)).map((s) => {
                  const SecIcon = s.Icon;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className={`${styles.navItem} ${activeSection === s.id ? styles.navItemActive : ""}`}
                      onClick={() => setActiveSection(s.id)}
                      aria-pressed={activeSection === s.id}
                    >
                      <SecIcon className={styles.navItemIcon} width={16} height={16} />
                      <span>{s.label}</span>
                    </button>
                  );
                })
              )
            ) : (
              <>

            {/* Account — with sub-items when active */}
            <button
              className={`${styles.navItem} ${activeSection === "account" ? styles.navItemActive : ""}`}
              onClick={() => setActiveSection("account")}
              aria-pressed={activeSection === "account"}
            >
              <AccountIcon className={styles.navItemIcon} width={16} height={16} />
              <span>Account</span>
            </button>
            {activeSection === "account" && (
              <div className={styles.navTreeGroup}>
                {ACCOUNT_SUB_SECTIONS.map((sub) => {
                  const isActive = activeSubSection === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      className={`${styles.navTreeItem} ${isActive ? styles.navTreeItemActive : ""}`}
                      onClick={() => setActiveSubSection(sub.id)}
                      aria-pressed={isActive}
                    >
                      {sub.label}
                    </button>
                  );
                })}
              </div>
            )}

            {navBtn("content-social", "Content & Social", AccountIcon)}

            {/* Data & Privacy — expandable with sub-items when active */}
            <button
              className={`${styles.navItem} ${activeSection === "data-privacy" ? styles.navItemActive : ""}`}
              onClick={() => setActiveSection("data-privacy")}
              aria-pressed={activeSection === "data-privacy"}
            >
              <PrivacyIcon className={styles.navItemIcon} width={16} height={16} />
              <span>Data & Privacy</span>
            </button>
            {activeSection === "data-privacy" && (
              <div className={styles.navTreeGroup}>
                {DATA_PRIVACY_SUB_SECTIONS.map((sub) => {
                  const isActive = activeDataPrivacySubSection === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      className={`${styles.navTreeItem} ${isActive ? styles.navTreeItemActive : ""}`}
                      onClick={() => setActiveDataPrivacySubSection(sub.id)}
                      aria-pressed={isActive}
                    >
                      {sub.label}
                    </button>
                  );
                })}
              </div>
            )}

            {navBtn("authorized-apps", "Authorised Apps", AccountIcon, true)}
            {navBtn("connections", "Connections", ConnectionsIcon, true)}
            {navBtn("notifications", "Notifications", NotificationsIcon, true)}

            {/* Billing group */}
            <div className={styles.navGroupDivider} />
            <div className={styles.navGroupTitle}>Billing</div>
            {navBtn("nitro", "Nitro", NitroIcon, true)}
            {navBtn("server-boost", "Server Boost", NitroIcon, true)}
            {navBtn("subscriptions", "Subscriptions", SubscriptionsIcon, true)}
            {navBtn("gift-inventory", "Gift Inventory", GiftIcon, true)}
            {navBtn("billing", "Billing", BillingIcon, true)}

            {/* Experience group */}
            <div className={styles.navGroupDivider} />
            <div className={styles.navGroupTitle}>Experience</div>
            {navBtn("voice-video", "Voice & Video", VoiceIcon, true)}

            {/* Appearance — expandable with sub-items when active */}
            <button
              className={`${styles.navItem} ${activeSection === "appearance" ? styles.navItemActive : ""}`}
              onClick={() => setActiveSection("appearance")}
              aria-pressed={activeSection === "appearance"}
            >
              <AppearanceIcon className={styles.navItemIcon} width={16} height={16} />
              <span>Appearance</span>
            </button>
            {activeSection === "appearance" && (
              <div className={styles.navTreeGroup}>
                {APPEARANCE_SUB_SECTIONS.map((sub) => {
                  const isActive = activeAppearanceSubSection === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      className={`${styles.navTreeItem} ${isActive ? styles.navTreeItemActive : ""}`}
                      onClick={() => setActiveAppearanceSubSection(sub.id)}
                      aria-pressed={isActive}
                    >
                      {sub.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Accessibility — expandable with sub-items when active */}
            <button
              className={`${styles.navItem} ${activeSection === "accessibility" ? styles.navItemActive : ""}`}
              onClick={() => setActiveSection("accessibility")}
              aria-pressed={activeSection === "accessibility"}
            >
              <AccessibilityIcon className={styles.navItemIcon} width={16} height={16} />
              <span>Accessibility</span>
            </button>
            {activeSection === "accessibility" && (
              <div className={styles.navTreeGroup}>
                {ACCESSIBILITY_SUB_SECTIONS.map((sub) => {
                  const isActive = activeAccessibilitySubSection === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      className={`${styles.navTreeItem} ${isActive ? styles.navTreeItemActive : ""}`}
                      onClick={() => setActiveAccessibilitySubSection(sub.id)}
                      aria-pressed={isActive}
                    >
                      {sub.label}
                    </button>
                  );
                })}
              </div>
            )}

            {navBtn("keybinds", "Keybinds", KeybindsIcon)}
            {navBtn("language", "Language & Time", LanguageIcon, true)}
            {navBtn("streamer-mode", "Streamer Mode", VideoIcon, true)}

            {/* Activity group */}
            <div className={styles.navGroupDivider} />
            <div className={styles.navGroupTitle}>Activity</div>
            {navBtn("activity-privacy", "Activity Privacy", PrivacyIcon, true)}

            {/* Developer */}
            {navBtn("developer", "Developer", AccountIcon, true)}

            <div className={styles.navDivider} />

            {/* Log Out */}
            <button
              type="button"
              className={`${styles.navItemDanger} ${styles.navItemDangerDisabled}`}
              disabled
            >
              <LogoutIcon className={styles.navItemIcon} width={16} height={16} />
              <span>Log Out</span>
            </button>

            {/* Version info */}
            <div className={styles.navVersionInfo}>
              <span className={styles.navVersionNumber}>stable 550532 (2383ca4)</span>
              <div className={styles.navVersionLinks}>
                <span className={styles.navVersionLink}>Privacy Policy</span>
                <span>•</span>
                <span className={styles.navVersionLink}>Terms of Service</span>
                <span>•</span>
                <span className={styles.navVersionLink}>More</span>
              </div>
            </div>
              </>
            )}
          </div>
        </nav>

        {/* ── Right Content ── */}
        <div className={styles.content}>
          {/* Fixed header: section title left, close button right */}
          <div className={styles.contentHeader}>
            <span className={styles.contentHeaderTitle}>
              {isSearching && matchedSections.size === 0 ? "Search Results" : SECTION_LABELS[activeSection]}
            </span>
            <button className={styles.closeBtn} onClick={onClose} aria-label="Close settings">
              <CloseIcon width={16} height={16} />
            </button>
          </div>

          <div className={styles.contentScroll} ref={contentScrollRef}>
            {isSearching && matchedSections.size === 0 ? (
              <div className={styles.searchEmpty}>
                <SearchIcon className={styles.searchEmptyIcon} width={48} height={48} />
                <p className={styles.searchEmptyTitle}>No results found</p>
                <p className={styles.searchEmptyHint}>
                  We couldn&apos;t find any settings matching &ldquo;{searchQuery.trim()}&rdquo;.
                </p>
              </div>
            ) : (
              <SettingsFilterProvider value={isSearching ? searchQuery : ""}>
            {activeSection === "account" && user && (
              <AccountContent
                user={user}
                activeSubSection={activeSubSection}
                onSubSectionChange={setActiveSubSection}
                scrollContainerRef={contentScrollRef}
              />
            )}
            {activeSection === "profile" && user && (
              <ProfileContent user={user} initialTab={initialProfileTab} />
            )}
            {activeSection === "content-social" && (
              <ContentSocialContent />
            )}
            {activeSection === "data-privacy" && (
              <DataPrivacyContent
                activeSubSection={activeDataPrivacySubSection}
                onSubSectionChange={setActiveDataPrivacySubSection}
                scrollContainerRef={contentScrollRef}
              />
            )}
            {activeSection === "appearance" && (
              <AppearanceContent
                activeSubSection={activeAppearanceSubSection}
                onSubSectionChange={setActiveAppearanceSubSection}
                scrollContainerRef={contentScrollRef}
                onNavigateSection={(section) => {
                  setActiveSection(section);
                  // The "Accessibility" card → land on Colour & Contrast (Saturation).
                  if (section === "accessibility") setActiveAccessibilitySubSection("colour-contrast");
                }}
              />
            )}
            {activeSection === "accessibility" && (
              <AccessibilityContent
                activeSubSection={activeAccessibilitySubSection}
                onSubSectionChange={setActiveAccessibilitySubSection}
                scrollContainerRef={contentScrollRef}
                onNavigateSection={(section) => {
                  setActiveSection(section);
                  // The "Appearance" card → land on the Theme (app theme) sub-section.
                  if (section === "appearance") setActiveAppearanceSubSection("theme");
                }}
              />
            )}
            {activeSection === "keybinds" && (
              <KeybindsContent />
            )}
            {activeSection !== "account" && activeSection !== "profile" && activeSection !== "content-social" && activeSection !== "data-privacy" && activeSection !== "appearance" && activeSection !== "accessibility" && activeSection !== "keybinds" && (
              <GenericContent section={activeSection} />
            )}
              </SettingsFilterProvider>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}

/* ── Generic placeholder ─────────────────────────────────────────────────── */
interface GenericContentProps {
  section: SettingsSection;
}

function GenericContent({ section }: GenericContentProps) {
  const label = SECTION_LABELS[section] ?? section;
  return (
    <div className={styles.genericContent}>
      <h2 className={styles.sectionHeading}>{label}</h2>
      <div className={styles.infoCard}>
        <div className={styles.placeholderText}>
          <span>{label} settings coming soon.</span>
        </div>
      </div>
    </div>
  );
}
