"use client";

import React, { useState, useEffect } from "react";
import useSWR, { mutate } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { USER_ENDPOINTS } from "@/api/endpoints";
import { ToggleSwitch } from "@/components/common/ToggleSwitch";
import {
  AppearanceIcon,
  AccessibilityIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  CheckIcon,
} from "@/components/icons";
import type { UserSettings, AppearanceSubSection, SettingsSection } from "./types";
import { FilterRow, useSettingsFilterQuery } from "./settingsFilter";
import styles from "./UserSettingsModal.module.css";

type ThemeValue = "light" | "ash" | "dark" | "onyx" | "system";

const THEME_SWATCHES: { value: ThemeValue; label: string; bg: string; border?: string; isSync?: boolean }[] = [
  { value: "light",  label: "Light",               bg: "#ffffff",  border: "#e3e5e8" },
  { value: "ash",    label: "Ash",                  bg: "#313338" },
  { value: "dark",   label: "Dark",                 bg: "#1e1f22" },
  { value: "onyx",   label: "Onyx",                 bg: "#060607" },
  { value: "system", label: "Sync with computer",   bg: "linear-gradient(135deg, #ffffff 50%, #313338 50%)", isSync: true },
];

// 21 colour theme gradient swatches (UI-only, no interaction needed)
const COLOUR_SWATCHES: string[] = [
  "linear-gradient(135deg,#b5eacc,#f0f9e8)",
  "linear-gradient(135deg,#f5c6a0,#fde9d4)",
  "linear-gradient(135deg,#bcc9e8,#dce5f5)",
  "linear-gradient(135deg,#e8ebc4,#f5f6e0)",
  "linear-gradient(135deg,#f2c4c4,#fce8e8)",
  "linear-gradient(135deg,#d8c8f0,#ede4fa)",
  "linear-gradient(135deg,#c0dff0,#e2f1fa)",
  "linear-gradient(135deg,#e8efc4,#f3f6e0)",
  "linear-gradient(135deg,#f0e6b4,#faf4d8)",
  "linear-gradient(135deg,#c86dd0,#7856d4)",
  "linear-gradient(135deg,#4a5cc8,#7b4dcf)",
  "linear-gradient(135deg,#3a7a3a,#6e2e00)",
  "linear-gradient(135deg,#8a0000,#1a0000)",
  "linear-gradient(135deg,#1a1060,#2e0a5a)",
  "linear-gradient(135deg,#7a4a30,#3a2010)",
  "linear-gradient(135deg,#5a6080,#303850)",
  "linear-gradient(135deg,#305050,#102030)",
  "linear-gradient(135deg,#7a5080,#402050)",
  "linear-gradient(135deg,#80602a,#401800)",
  "linear-gradient(135deg,#105880,#002040)",
  "linear-gradient(135deg,#1a3a80,#000a40)",
];

type SpoilerMode = "on_click" | "always" | "moderated_servers";

const SPOILER_OPTIONS: { value: SpoilerMode; label: string }[] = [
  { value: "on_click",          label: "On click" },
  { value: "always",            label: "Always" },
  { value: "moderated_servers", label: "On servers I moderate" },
];

interface AppearanceContentProps {
  activeSubSection: AppearanceSubSection;
  onSubSectionChange: (sub: AppearanceSubSection) => void;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  /** Switch the whole settings modal to another top-level section (used by the
   *  "Related Settings → Accessibility" row). */
  onNavigateSection?: (section: SettingsSection) => void;
}

export default function AppearanceContent({ activeSubSection, onSubSectionChange, scrollContainerRef, onNavigateSection }: AppearanceContentProps) {
  const { data: s, isLoading } = useSWR<UserSettings>(USER_ENDPOINTS.settings, fetcher);
  const [spoilerOpen, setSpoilerOpen] = useState(false);
  const filterQuery = useSettingsFilterQuery();

  // Stable refs for each sub-section anchor — stored in a ref so the object
  // identity never changes across renders (avoids stale-closure issues).
  const themeRef       = React.useRef<HTMLDivElement>(null);
  const appIconRef     = React.useRef<HTMLDivElement>(null);
  const messagesRef    = React.useRef<HTMLDivElement>(null);
  const chatBoxRef     = React.useRef<HTMLDivElement>(null);
  const searchRef      = React.useRef<HTMLDivElement>(null);
  const streamerRef    = React.useRef<HTMLDivElement>(null);

  const sectionRefs: Record<AppearanceSubSection, React.RefObject<HTMLDivElement | null>> = React.useMemo(() => ({
    theme:           themeRef,
    "app-icon":      appIconRef,
    messages:        messagesRef,
    "chat-box":      chatBoxRef,
    search:          searchRef,
    "streamer-mode": streamerRef,
  }), [themeRef, appIconRef, messagesRef, chatBoxRef, searchRef, streamerRef]);

  // While a programmatic scroll (click-nav / search deep-link) is in flight,
  // the scroll-spy is suppressed so intermediate sections passing through the
  // observer band can't hijack the jump. Mirrors AccountContent's pattern.
  const isScrollingToRef = React.useRef(false);

  // Scroll-spy: observe which section anchor is nearest the top
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (isScrollingToRef.current) return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          const id = visible[0].target.getAttribute("data-section") as AppearanceSubSection;
          if (id) onSubSectionChange(id);
        }
      },
      { root: container, rootMargin: "-20% 0px -60% 0px", threshold: 0 }
    );

    Object.values(sectionRefs).forEach((ref) => {
      if (ref.current) observer.observe(ref.current);
    });

    return () => observer.disconnect();
  }, [scrollContainerRef, onSubSectionChange, sectionRefs]);

  // Click-nav: scroll to sub-section when activeSubSection changes from outside
  const lastClickedRef = React.useRef<AppearanceSubSection | null>(null);
  useEffect(() => {
    if (lastClickedRef.current === activeSubSection) return;
    const ref = sectionRefs[activeSubSection];
    const container = scrollContainerRef.current;
    if (ref?.current && container) {
      const el = ref.current;
      isScrollingToRef.current = true;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      lastClickedRef.current = activeSubSection;
      // Late content (images / SWR data) can shift anchor offsets and land the
      // first scroll short — re-assert a couple of times while the spy stays
      // suppressed, then re-arm it once the scroll has settled.
      const t1 = setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 200);
      const t2 = setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 500);
      const t3 = setTimeout(() => { isScrollingToRef.current = false; }, 1400);
      return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
    }
  }, [activeSubSection, scrollContainerRef, sectionRefs]);

  async function patch(p: Partial<Record<string, boolean | string>>) {
    await mutationFetcher(USER_ENDPOINTS.settings, { method: "PATCH", body: p });
    mutate(USER_ENDPOINTS.settings);
  }

  // Reusable toggle row helper (returns JSX, not a component — no hook calls inside).
  // Wrapped in FilterRow so search hides non-matching toggles automatically.
  function toggleRow(
    label: string,
    field: string,
    value: number,
    disabled = false,
    subtitle?: string,
  ) {
    return (
      <FilterRow terms={[label, subtitle]}>
        <div className={styles.msgToggleRow}>
          <div className={`${styles.msgToggleLeft} ${disabled ? styles.msgToggleLeftDisabled : ""}`}>
            <span className={`${styles.msgToggleLabel} ${disabled ? styles.msgToggleLabelDisabled : ""}`}>
              {label}
            </span>
            {subtitle && <span className={styles.msgToggleSubtitle}>{subtitle}</span>}
          </div>
          <ToggleSwitch
            checked={value === 1}
            onChange={(val) => patch({ [field]: val })}
            disabled={disabled}
            label={label}
          />
        </div>
      </FilterRow>
    );
  }

  if (isLoading || !s) {
    return (
      <div className={styles.appearanceWrap}>
        <p className={styles.placeholderText}>Loading…</p>
      </div>
    );
  }

  const theme = (s.theme as ThemeValue) ?? "dark";
  const spoilerLabel = SPOILER_OPTIONS.find((o) => o.value === s.spoiler_reveal_mode)?.label ?? "On click";

  return (
    <div className={styles.appearanceWrap}>

      {/* ══════════════ THEME ══════════════ */}
      <FilterRow terms={["Theme", "dark mode", "light mode", "Default Themes", "light", "ash", "dark", "onyx", "Colour Themes", "Sync theme across my devices", "Apply theme to other users' profiles"]}>
      <div ref={sectionRefs.theme} data-section="theme" className={styles.apAnchor}>
        <h2 className={styles.sectionHeading}>Theme</h2>
        {/* Theme controls are disabled in this offline env (no theme engine wired) */}
        <div className={styles.apSectionDisabled}>
        <p className={styles.apBlockLabel}>Default Themes</p>
        <div className={styles.apSwatchRow}>
          {THEME_SWATCHES.map((sw) => {
            const isActive = theme === sw.value;
            return (
              <div key={sw.value} className={styles.apSwatchOuter}>
                <button
                  className={`${styles.apSwatch} ${isActive ? styles.apSwatchActive : ""}`}
                  style={{ background: sw.bg, border: sw.border ? `1px solid ${sw.border}` : "none" }}
                  aria-label={sw.label}
                  aria-pressed={isActive}
                  onClick={() => patch({ theme: sw.value })}
                >
                  {sw.isSync && (
                    <span className={styles.apSwatchSyncIcon}>
                      <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
                        <path d="M12 4V1L8 5l4 4V6c3.31 0 6 2.69 6 6 0 1.01-.25 1.97-.7 2.8l1.46 1.46C19.54 15.03 20 13.57 20 12c0-4.42-3.58-8-8-8zm0 14c-3.31 0-6-2.69-6-6 0-1.01.25-1.97.7-2.8L5.24 7.74C4.46 8.97 4 10.43 4 12c0 4.42 3.58 8 8 8v3l4-4-4-4v3z" fill="var(--header-secondary)"/>
                      </svg>
                    </span>
                  )}
                </button>
                {isActive && (
                  <span className={styles.apSwatchCheckOuter}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                      <circle cx="12" cy="12" r="10" fill="white"/>
                      <path fill="var(--brand-500)" fillRule="evenodd" clipRule="evenodd" d="M12 23C5.925 23 1 18.075 1 12S5.925 1 12 1s11 4.925 11 11-4.925 11-11 11zm4.77-13.94a1 1 0 0 0-1.54-1.12l-4.5 6.18-1.99-2.31a1 1 0 0 0-1.52 1.31l2.75 3.19a1 1 0 0 0 1.53-.09l5.27-7.16z"/>
                    </svg>
                  </span>
                )}
                <span className={styles.apSwatchLabel}>{sw.label}</span>
              </div>
            );
          })}
        </div>

        {!filterQuery && (<>
        <div className={styles.apNitroBanner}>
          <div className={styles.apNitroBannerImg}><div className={styles.apNitroBannerImgPlaceholder} /></div>
          <div className={styles.apNitroBannerText}>
            <p className={styles.apNitroBannerTitle}>Make your Discord look <em>*juuusst*</em> right</p>
            <p className={styles.apNitroBannerDesc}>Create your own custom theme to make Discord uniquely yours. Only with Nitro.</p>
          </div>
          <button className={styles.apNitroBannerBtn}>Try It Out</button>
        </div>

        <div className={styles.apColourSection}>
          <div className={styles.apColourHeader}>
            <div>
              <p className={styles.apColourTitle}>Colour Themes
                <span className={styles.apColourNitroIcon}>
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" style={{ marginLeft: 6, verticalAlign: "middle", color: "var(--brand-500)" }}>
                    <path d="M16.23 12c0 1.29-.95 2.25-2.22 2.25A2.18 2.18 0 0 1 11.8 12c0-1.29.95-2.25 2.22-2.25 1.27 0 2.22.96 2.22 2.25ZM23 12c0 5.01-4 9-8.99 9a8.93 8.93 0 0 1-8.75-6.9H3.34l-.9-4.2H5.3c.26-.96.68-1.89 1.21-2.7H1.89L1 3h12.74C19.13 3 23 6.99 23 12Zm-4.26 0c0-2.67-2.1-4.8-4.73-4.8A4.74 4.74 0 0 0 9.28 12c0 2.67 2.1 4.8 4.73 4.8a4.74 4.74 0 0 0 4.73-4.8Z" />
                  </svg>
                </span>
              </p>
              <p className={styles.apColourSub}>Unlock more themes with <span className={styles.apNitroLink}>Nitro</span>.</p>
            </div>
            <div className={styles.apColourActions}>
              <button className={styles.apColourPreviewBtn}>Preview Theme</button>
              <button className={styles.apColourUnlockBtn}>
                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" style={{ flexShrink: 0 }}>
                  <path d="M16.23 12c0 1.29-.95 2.25-2.22 2.25A2.18 2.18 0 0 1 11.8 12c0-1.29.95-2.25 2.22-2.25 1.27 0 2.22.96 2.22 2.25ZM23 12c0 5.01-4 9-8.99 9a8.93 8.93 0 0 1-8.75-6.9H3.34l-.9-4.2H5.3c.26-.96.68-1.89 1.21-2.7H1.89L1 3h12.74C19.13 3 23 6.99 23 12Zm-4.26 0c0-2.67-2.1-4.8-4.73-4.8A4.74 4.74 0 0 0 9.28 12c0 2.67 2.1 4.8 4.73 4.8a4.74 4.74 0 0 0 4.73-4.8Z" />
                </svg>
                Unlock with Nitro
              </button>
            </div>
          </div>
          <div className={styles.apColourGrid}>
            <div className={`${styles.apColourSwatch} ${styles.apColourSwatchCustom}`}>
              <span className={styles.apNewBadge}>new</span>
              <AppearanceIcon width={20} height={20} />
            </div>
            {COLOUR_SWATCHES.map((grad, i) => (
              <div key={i} className={styles.apColourSwatch} style={{ background: grad }} />
            ))}
          </div>
        </div>
        </>)}

        {toggleRow("Sync theme across my devices", "sync_theme_across_devices", s.sync_theme_across_devices)}
        {toggleRow("Apply theme to other users’ profiles", "apply_theme_to_profiles", s.apply_theme_to_profiles)}
        </div>
        {!filterQuery && (<>
        <p className={styles.apRelatedTitle}>Related Settings</p>
        <button type="button" className={styles.apRelatedRow} onClick={() => onNavigateSection?.("accessibility")}>
          <AccessibilityIcon className={styles.apRelatedIcon} width={32} height={32} />
          <div className={styles.apRelatedText}>
            <span className={styles.apRelatedLabel}>Accessibility</span>
            <span className={styles.apRelatedDesc}>Change saturation of colours, enable high-contrast mode and more</span>
          </div>
          <ChevronRightIcon className={styles.apRelatedChevron} width={20} height={20} />
        </button>
        </>)}
      </div>
      </FilterRow>

      {/* ══════════════ APP ICON ══════════════ */}
      <FilterRow terms={["App Icon", "icon"]}>
      <div ref={sectionRefs["app-icon"]} data-section="app-icon" className={styles.apAnchor}>
        {!filterQuery && <div className={styles.apSectionDivider} />}
        <h2 className={styles.sectionHeading}>App Icon</h2>
        <p className={styles.placeholderText}>App Icon settings coming soon.</p>
      </div>
      </FilterRow>

      {/* ══════════════ MESSAGES ══════════════ */}
      <FilterRow terms={["Messages", "media", "embeds", "spoilers", "reactions", "Show embeds and link previews", "Show emoji reactions", "Show spoiler content", "Open threads in split view", "Show user avatars", "Favourites"]}>
      <div ref={sectionRefs.messages} data-section="messages" className={styles.apAnchor}>
        {!filterQuery && <div className={styles.apSectionDivider} />}
        <h2 className={styles.sectionHeading}>Messages</h2>
        {!filterQuery && <h3 className={styles.msgGroupHeading}>Show images, videos and lolcats...</h3>}
        {toggleRow("When posted as links to chat",      "render_media_links",   s.render_media_links)}
        {toggleRow("When uploaded directly to Discord", "render_media_uploads", s.render_media_uploads)}
        {/* Disabled: rich embeds/link previews need internet (Open Graph fetch), unavailable in this offline env. */}
        {toggleRow("Show embeds and link previews",     "show_embeds",          s.show_embeds,          true)}
        {toggleRow("Show emoji reactions",              "show_reactions",       s.show_reactions)}

        {/* Spoiler dropdown */}
        <FilterRow terms={["Show spoiler content", "spoilers", "on click", "always"]}>
        <div className={styles.msgToggleRow}>
          <span className={styles.msgToggleLabel}>Show spoiler content</span>
          <div className={styles.msgDropdownWrap}>
            <button
              className={`${styles.msgDropdownBtn} ${spoilerOpen ? styles.msgDropdownBtnOpen : ""}`}
              onClick={() => setSpoilerOpen((p) => !p)}
              aria-haspopup="listbox"
              aria-expanded={spoilerOpen}
            >
              <span>{spoilerLabel}</span>
              <ChevronDownIcon
                className={`${styles.msgDropdownChevron} ${spoilerOpen ? styles.msgDropdownChevronOpen : ""}`}
                width={18}
                height={18}
              />
            </button>
            {spoilerOpen && (
              <div className={styles.msgDropdownMenu} role="listbox">
                {SPOILER_OPTIONS.map((opt) => {
                  const selected = s.spoiler_reveal_mode === opt.value;
                  return (
                    <button key={opt.value} role="option" aria-selected={selected}
                      className={`${styles.msgDropdownOption} ${selected ? styles.msgDropdownOptionActive : ""}`}
                      onClick={() => { patch({ spoiler_reveal_mode: opt.value }); setSpoilerOpen(false); }}>
                      <span>{opt.label}</span>
                      {selected && <CheckIcon className={styles.msgDropdownCheck} width={18} height={18} />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        </FilterRow>

        {toggleRow("Open threads in split view", "threads_split_view", s.threads_split_view)}
        {toggleRow("Show user avatars", "show_user_avatars", s.show_user_avatars, true,
          "To hide avatars, go to Accessibility and select Compact under Chat Message Display.")}

        {/* Favourites BETA — UI only */}
        <FilterRow terms={["Favourites", "favorites", "beta"]}>
        <div className={styles.msgFavRow}>
          <div className={styles.msgFavLeft}>
            <span className={styles.msgToggleLabel}>Favourites</span>
            <span className={styles.msgBetaBadge}>BETA</span>
          </div>
          <div className={styles.msgFavDesc}>Your Favourites stay saved, even if you toggle this off.{" "}<span className={styles.msgLearnMore}>Learn more.</span></div>
          <div className={styles.msgFavActions}>
            <button className={styles.msgPreviewBtn}>Preview</button>
            <button className={styles.msgNitroBtn}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                <path d="M16.23 12c0 1.29-.95 2.25-2.22 2.25A2.18 2.18 0 0 1 11.8 12c0-1.29.95-2.25 2.22-2.25 1.27 0 2.22.96 2.22 2.25ZM23 12c0 5.01-4 9-8.99 9a8.93 8.93 0 0 1-8.75-6.9H3.34l-.9-4.2H5.3c.26-.96.68-1.89 1.21-2.7H1.89L1 3h12.74C19.13 3 23 6.99 23 12Zm-4.26 0c0-2.67-2.1-4.8-4.73-4.8A4.74 4.74 0 0 0 9.28 12c0 2.67 2.1 4.8 4.73 4.8a4.74 4.74 0 0 0 4.73-4.8Z" />
              </svg>
              Get Nitro
            </button>
          </div>
        </div>
        </FilterRow>
        {!filterQuery && (<>
        <p className={styles.apRelatedTitle}>Related Settings</p>
        <button type="button" className={styles.apRelatedRow} onClick={() => onNavigateSection?.("accessibility")}>
          <AccessibilityIcon className={styles.apRelatedIcon} width={32} height={32} />
          <div className={styles.apRelatedText}>
            <span className={styles.apRelatedLabel}>Accessibility</span>
            <span className={styles.apRelatedDesc}>Adjust the visual density of chat messages and UI</span>
          </div>
          <ChevronRightIcon className={styles.apRelatedChevron} width={20} height={20} />
        </button>
        </>)}
      </div>
      </FilterRow>

      {/* ══════════════ CHAT BOX ══════════════ */}
      <FilterRow terms={["Chat Box", "composer", "typing", "Preview emojis, mentions and markdown syntax as you type", "Automatically convert emoticons in your messages to emojis", "Show stickers in autocomplete results", "Show send message button"]}>
      <div ref={sectionRefs["chat-box"]} data-section="chat-box" className={styles.apAnchor}>
        {!filterQuery && <div className={styles.apSectionDivider} />}
        <h2 className={styles.sectionHeading}>Chat Box</h2>
        {/* Disabled: live in-editor rich preview would require a contentEditable composer rewrite (not yet implemented). */}
        {toggleRow("Preview emojis, mentions and markdown syntax as you type", "composer_preview_syntax", s.composer_preview_syntax, true)}
        {toggleRow(
          "Automatically convert emoticons in your messages to emojis",
          "emoticons_to_emoji", s.emoticons_to_emoji, false,
          "For example, when you type :) Discord will convert it to 🙂"
        )}
        {toggleRow("Show stickers in autocomplete results", "stickers_in_autocomplete", s.stickers_in_autocomplete)}
        {toggleRow("Show send message button", "show_send_button", s.show_send_button)}
      </div>
      </FilterRow>

      {/* ══════════════ SEARCH ══════════════ */}
      <FilterRow terms={["Search", "dm search", "search scope", "By default, searching in DMs"]}>
      <div ref={sectionRefs.search} data-section="search" className={styles.apAnchor}>
        {!filterQuery && <div className={styles.apSectionDivider} />}
        <h2 className={styles.sectionHeading}>Search</h2>
        <p className={`${styles.msgToggleLabel} ${styles.mb16}`}>By default, searching in DMs...</p>
        <div className={styles.csRadioGroup}>
          {([
            { value: "current", label: "Searches only in the selected DM" },
            { value: "all",     label: "Searches across all my DMs" },
          ] as const).map(({ value, label }) => (
            <label key={value} className={styles.csRadioRow}>
              <input
                type="radio"
                name="dm_search_scope"
                value={value}
                checked={s.dm_search_scope === value}
                onChange={() => patch({ dm_search_scope: value })}
                className={styles.csRadioInput}
              />
              <span className={`${styles.csRadio} ${s.dm_search_scope === value ? styles.csRadioChecked : ""}`} aria-hidden="true">
                {s.dm_search_scope === value && <span className={styles.csRadioDot} />}
              </span>
              <span className={styles.csRadioText}>
                <span className={styles.csRadioLabel}>{label}</span>
              </span>
            </label>
          ))}
        </div>
      </div>
      </FilterRow>

      {/* ══════════════ STREAMER MODE ══════════════ */}
      <FilterRow terms={["Streamer Mode", "streaming", "obs", "Enable Streamer Mode", "Hide my personal information", "Hide invite links to my Discord servers", "Disable all sound effects", "Disable notifications"]}>
      <div ref={sectionRefs["streamer-mode"]} data-section="streamer-mode" className={styles.apAnchor}>
        {!filterQuery && <div className={styles.apSectionDivider} />}
        <h2 className={styles.sectionHeading}>Streamer Mode</h2>

        {/* Streamer Mode is disabled in this offline env (no stream-overlay engine) */}
        <div className={styles.apSectionDisabled}>
        {/* Enable toggle with subtitle */}
        <FilterRow terms={["Enable Streamer Mode", "streaming mode"]}>
        <div className={styles.msgToggleRow}>
          <div className={styles.msgToggleLeft}>
            <span className={`${styles.msgToggleLabel} ${styles.labelBold}`}>Enable Streamer Mode</span>
            <span className={styles.msgToggleSubtitle}>Streamer Mode hides your personal info so others watching your stream can&apos;t see it.</span>
          </div>
          <ToggleSwitch
            checked={s.streamer_mode_enabled === 1}
            onChange={(val) => patch({ streamer_mode_enabled: val })}
            label="Enable Streamer Mode"
          />
        </div>
        </FilterRow>

        {!filterQuery && <p className={styles.smSubheading}>If Streamer Mode is enabled...</p>}

        {toggleRow("Hide my personal information, such as email, connected accounts and notes", "sm_hide_personal_info", s.sm_hide_personal_info)}
        {toggleRow("Hide invite links to my Discord servers", "sm_hide_invite_links", s.sm_hide_invite_links)}
        {toggleRow("Disable all sound effects", "sm_disable_sounds", s.sm_disable_sounds)}
        {toggleRow("Disable notifications", "sm_disable_notifications", s.sm_disable_notifications)}
        </div>
      </div>
      </FilterRow>

      <div className={styles.spacer60} />
    </div>
  );
}
