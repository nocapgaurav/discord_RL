"use client";

import React, { useState, useEffect, useMemo } from "react";
import useSWR, { useSWRConfig } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { USER_ENDPOINTS } from "@/api/endpoints";
import { ToggleSwitch } from "@/components/common/ToggleSwitch";
import Avatar from "@/components/common/Avatar";
import { useCurrentUser } from "@/lib/useCurrentUser";
import { AppearanceIcon, ChevronDownIcon, ChevronRightIcon, PlayIcon, CheckIcon, DiscordLogoIcon } from "@/components/icons";
import { FilterRow, useSettingsFilterQuery } from "./settingsFilter";
import styles from "./UserSettingsModal.module.css";
import type { AccessibilitySubSection } from "./UserSettingsModal";
import type { SettingsSection } from "./types";

// ── Preview panel (exported so parent can render it outside contentScroll) ────

export function AccessibilityPreview({ fontSize, underlineLinks }: { fontSize: number; underlineLinks: boolean }) {
  const { user } = useCurrentUser();
  const name = user?.display_name ?? user?.username ?? "You";
  const avatarSrc = user?.avatar_url ?? null;
  const seed = user?.user_id ?? 1;

  // Author header — repeated for both example messages, exactly like the real
  // preview. The `rc-name` class + sample `--role-color` make the Role Colours /
  // Display Name Styles settings visibly change this name live.
  // Time is first in the DOM so compact mode reads "[time] [author] message"
  // inline; cozy mode uses flex `order` to show "[author] [time]".
  const header = (
    <div className={styles.accPreviewMsgHeader}>
      <span className={styles.accPreviewMsgTime}>3:03 PM</span>
      <span
        className={`${styles.accPreviewMsgAuthor} rc-name`}
        style={{ "--role-color": "#c879f0" } as React.CSSProperties}
      >
        {name}
      </span>
    </div>
  );

  return (
    <div className={styles.accPreviewWrap}>
      <p className={styles.accPreviewLabelTitle}>Preview</p>
      <div className={styles.accPreviewBox}>
        {/* Message list */}
        <ol className={styles.accPreviewMessages} aria-label="Example messages">
          {/* Message 1 */}
          <li className={styles.accPreviewMsg}>
            <span className={styles.accPreviewMsgAvatarSlot}>
              <Avatar src={avatarSrc} seed={seed} size={40} alt={name} />
            </span>
            <div className={styles.accPreviewMsgBody}>
              {header}
              <div className={styles.accPreviewMsgText} style={{ fontSize }}>
                what happened to all the beans
              </div>
              {/* Reactions */}
              <div className={styles.accPreviewReactions}>
                <span className={styles.accPreviewReactionActive}>🥀 3</span>
                <span className={styles.accPreviewReaction}>🪤 1</span>
              </div>
            </div>
          </li>
          {/* Message 2 */}
          <li className={styles.accPreviewMsg}>
            <span className={styles.accPreviewMsgAvatarSlot}>
              <Avatar src={avatarSrc} seed={seed} size={40} alt={name} />
            </span>
            <div className={styles.accPreviewMsgBody}>
              {header}
              <div className={styles.accPreviewMsgText} style={{ fontSize }}>
                {"here's a link "}
                <a
                  className={styles.accPreviewLink}
                  href="#"
                  style={{ textDecoration: underlineLinks ? "underline" : "none" }}
                  onClick={(e) => e.preventDefault()}
                >
                  https://discord.com/accessibility
                </a>
              </div>
            </div>
          </li>
        </ol>

        {/* Right side: status-indicator avatars (Clyde glyphs) + example button */}
        <div className={styles.accPreviewRight}>
          <div className={styles.accPreviewAvatarStack}>
            {/* Online */}
            <div className={styles.accPreviewAvatarWrap}>
              <div className={styles.accPreviewAvatarCircle} style={{ background: "#248046" }}>
                <DiscordLogoIcon className={styles.accPreviewAvatarGlyph} width={20} height={20} />
              </div>
              <span className={styles.accStatusOnline} />
            </div>
            {/* DND */}
            <div className={styles.accPreviewAvatarWrap}>
              <div className={styles.accPreviewAvatarCircle} style={{ background: "#f0b232" }}>
                <DiscordLogoIcon className={styles.accPreviewAvatarGlyph} width={20} height={20} />
              </div>
              <span className={styles.accStatusDnd} />
            </div>
            {/* Online on mobile */}
            <div className={styles.accPreviewAvatarWrap}>
              <div className={styles.accPreviewAvatarCircle} style={{ background: "#f23f43" }}>
                <DiscordLogoIcon className={styles.accPreviewAvatarGlyph} width={20} height={20} />
              </div>
              <span className={styles.accStatusMobile} aria-hidden="true" />
            </div>
          </div>
          <button className={styles.accPreviewBtn} type="button">
            Example Button
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Slider ────────────────────────────────────────────────────────────────────

const FONT_STEPS = [12, 14, 15, 16, 18, 20, 24];

// Default chat font size — its label is always marked green (it's the
// "recommended" value), independent of the current selection.
const FONT_DEFAULT = 16;

function FontSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const min = FONT_STEPS[0];
  const max = FONT_STEPS[FONT_STEPS.length - 1];
  const current = FONT_STEPS.includes(value) ? value : FONT_DEFAULT;
  // Position by VALUE across the 12–24 range (not by index), so the steps are
  // unevenly spaced exactly like Discord (12/14/15/16 cluster on the left).
  // Inset by the 8px thumb radius so the thumb stays inside + aligns with the
  // native range input's thumb travel.
  const pos = (v: number) => `calc(${(v - min) / (max - min)} * (100% - 16px) + 8px)`;
  const nearestStep = (v: number) =>
    FONT_STEPS.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

  return (
    <div className={styles.accSliderWrap}>
      <div className={styles.accSliderTicks}>
        {FONT_STEPS.map((s) => (
          <span
            key={s}
            className={`${styles.accSliderTick} ${s === FONT_DEFAULT ? styles.accSliderTickActive : ""}`}
            style={{ left: pos(s) }}
          >
            {s}px
          </span>
        ))}
      </div>
      <div className={styles.accSliderTrackArea}>
        <div className={styles.accSliderTrack} />
        <div className={styles.accSliderFill} style={{ width: pos(current) }} />
        {FONT_STEPS.map((s) => (
          <span key={s} className={styles.accSliderNotch} style={{ left: pos(s) }} />
        ))}
        <div className={styles.accSliderThumb} style={{ left: pos(current) }} />
        <input
          type="range"
          min={min}
          max={max}
          step={1}
          value={current}
          onChange={(e) => onChange(nearestStep(Number(e.target.value)))}
          className={styles.accSliderInput}
          aria-label="Text size in chat"
        />
      </div>
    </div>
  );
}

// ── Radio group (used by Visual Density) ──────────────────────────────────────

interface RadioOption<T extends string> {
  value: T;
  label: string;
  description?: string;
}

function RadioGroup<T extends string>({
  label,
  description,
  value,
  options,
  onChange,
}: {
  label: string;
  description?: string;
  value: T;
  options: ReadonlyArray<RadioOption<T>>;
  onChange: (v: T) => void;
}) {
  return (
    <div className={styles.vdBlock}>
      <p className={`${styles.msgToggleLabel} ${styles.labelBold}`}>{label}</p>
      {description && <p className={styles.msgToggleSubtitle}>{description}</p>}
      <div className={styles.vdRadioGroup}>
        {options.map((opt) => {
          const selected = opt.value === value;
          return (
            <label key={opt.value} className={styles.vdRadioRow}>
              <input
                type="radio"
                className={styles.vdRadioInput}
                checked={selected}
                onChange={() => onChange(opt.value)}
                aria-label={opt.label}
              />
              <span
                className={`${styles.vdRadioIndicator} ${selected ? styles.vdRadioIndicatorSelected : ""}`}
                aria-hidden="true"
              >
                {selected && <span className={styles.vdRadioDot} />}
              </span>
              <span className={styles.vdRadioTextWrap}>
                <span className={styles.vdRadioLabel}>{opt.label}</span>
                {opt.description && (
                  <span className={styles.vdRadioOptDesc}>{opt.description}</span>
                )}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

// ── Spacing slider (Space Between Message Groups) ────────────────────────────

const SPACING_STEPS = [0, 4, 8, 16, 24];
// Default group spacing (cozy) — its label is always marked green, like Discord.
const SPACING_DEFAULT = 16;

function SpacingSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const min = SPACING_STEPS[0];
  const max = SPACING_STEPS[SPACING_STEPS.length - 1];
  const current = SPACING_STEPS.includes(value)
    ? value
    : SPACING_STEPS.reduce((a, b) => (Math.abs(b - value) < Math.abs(a - value) ? b : a));
  // Value-based positions over 0–24 (uneven spacing, like the font slider),
  // inset by the 8px thumb radius.
  const pos = (v: number) => `calc(${(v - min) / (max - min)} * (100% - 16px) + 8px)`;
  const nearestStep = (v: number) =>
    SPACING_STEPS.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a));

  return (
    <div className={styles.vdBlock}>
      <p className={`${styles.msgToggleLabel} ${styles.labelBold}`}>Space Between Message Groups</p>
      <p className={styles.msgToggleSubtitle}>Adjust the spacing between message groups.</p>
      <div className={styles.accSliderWrap}>
        <div className={styles.accSliderTicks}>
          {SPACING_STEPS.map((s) => (
            <span
              key={s}
              className={`${styles.accSliderTick} ${s === SPACING_DEFAULT ? styles.accSliderTickActive : ""}`}
              style={{ left: pos(s) }}
            >
              {s}px
            </span>
          ))}
        </div>
        <div className={styles.accSliderTrackArea}>
          <div className={styles.accSliderTrack} />
          <div className={styles.accSliderFill} style={{ width: pos(current) }} />
          {SPACING_STEPS.map((s) => (
            <span key={s} className={styles.accSliderNotch} style={{ left: pos(s) }} />
          ))}
          <div className={styles.accSliderThumb} style={{ left: pos(current) }} />
          <input
            type="range"
            min={min}
            max={max}
            step={1}
            value={current}
            onChange={(e) => onChange(nearestStep(Number(e.target.value)))}
            className={styles.accSliderInput}
            aria-label="Space between message groups"
          />
        </div>
      </div>
    </div>
  );
}

// ── Saturation slider (Colour & Contrast) ────────────────────────────────────

const SATURATION_STEPS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

function SaturationSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const current = Math.max(0, Math.min(100, value));
  // Evenly spaced 0–100 (step 10), inset by the 8px thumb radius.
  const pos = (v: number) => `calc(${v / 100} * (100% - 16px) + 8px)`;

  return (
    <div className={styles.vdBlock}>
      <p className={`${styles.msgToggleLabel} ${styles.labelBold}`}>Saturation</p>
      <p className={styles.msgToggleSubtitle}>
        Reduce the saturation of colours within the app, for those with colour sensitivities. This does not affect the saturation of images, videos, role colours or other user content.
      </p>
      <div className={styles.accSliderWrap}>
        <div className={styles.accSliderTicks}>
          {SATURATION_STEPS.map((s) => (
            <span key={s} className={styles.accSliderTick} style={{ left: pos(s) }}>
              {s}%
            </span>
          ))}
        </div>
        <div className={styles.accSliderTrackArea}>
          <div className={styles.accSliderTrack} />
          <div className={styles.accSliderFill} style={{ width: pos(current) }} />
          {SATURATION_STEPS.map((s) => (
            <span key={s} className={styles.accSliderNotch} style={{ left: pos(s) }} />
          ))}
          <div className={styles.accSliderThumb} style={{ left: pos(current) }} />
          <input
            type="range"
            min={0}
            max={100}
            step={10}
            value={current}
            onChange={(e) => onChange(Number(e.target.value))}
            className={styles.accSliderInput}
            aria-label="Saturation"
          />
        </div>
      </div>
    </div>
  );
}

// ── TTS rate slider (Audio & Screen Reader) ──────────────────────────────────

const TTS_STEPS = 11; // values 0..10

function TtsRateSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const clamped = Math.max(0, Math.min(TTS_STEPS - 1, value));

  return (
    <div className={styles.vdBlock}>
      <p className={`${styles.msgToggleLabel} ${styles.labelBold}`}>Text-to-speech rate</p>
      <p className={styles.msgToggleSubtitle}>
        Control the speed at which text is read aloud when using Speak Message or other text-to-speech features.
      </p>
      <div className={styles.vdSpacingWrap}>
        <div className={styles.ttsRateLabels}>
          <span className={`${styles.vdSpacingTick} ${clamped === 0 ? styles.vdSpacingTickActive : ""}`}>
            Slower
          </span>
          <span className={`${styles.vdSpacingTick} ${styles.ttsRateMidLabel} ${clamped === 1 ? styles.ttsRateMidLabelActive : ""}`}>
            x1.0
          </span>
          <span className={styles.ttsRateLabelSpacer} aria-hidden="true" />
          <span className={`${styles.vdSpacingTick} ${clamped === TTS_STEPS - 1 ? styles.vdSpacingTickActive : ""}`}>
            Faster
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={TTS_STEPS - 1}
          step={1}
          value={clamped}
          onChange={(e) => onChange(Number(e.target.value))}
          className={styles.vdSpacingSlider}
          aria-label="Text-to-speech rate"
        />
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

interface AccessibilityContentProps {
  activeSubSection: AccessibilitySubSection;
  onSubSectionChange: (sub: AccessibilitySubSection) => void;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  /** Switch the whole settings modal to another top-level section (used by the
   *  "Related Settings → Appearance" card). */
  onNavigateSection?: (section: SettingsSection) => void;
}

export default function AccessibilityContent({
  activeSubSection,
  onSubSectionChange,
  scrollContainerRef,
  onNavigateSection,
}: AccessibilityContentProps) {
  type Settings = {
    underline_links: number; display_name_styles: number; ui_density: string;
    chat_display: string; message_group_spacing: number; chat_font_size: number; saturation: number;
    saturation_custom_colours: number; high_contrast: number; role_colours: string;
    onoff_indicators: number; reduced_motion: number; sync_reduced_motion: number;
    play_gifs: number; play_animated_emojis: number; sticker_animations: string;
    tts_rate: number; show_image_descriptions: number; legacy_chat_input: number;
  };

  // Load from server once; then drive entirely from local state so
  // saves never trigger a re-render that resets scroll position.
  const { data: serverData } = useSWR<Settings>(USER_ENDPOINTS.settings, fetcher);
  const { mutate } = useSWRConfig();
  // Seed from the SWR cache when it's already warm (the usual case once the
  // modal has been opened) so mounting doesn't fire a settling `setS` re-render
  // — that re-render would otherwise cancel a deep-link scroll mid-flight.
  const [s, setS] = useState<Settings | null>(serverData ?? null);
  useEffect(() => { if (serverData && s === null) setS(serverData); }, [serverData, s]);

  const [roleColoursOpen, setRoleColoursOpen] = useState(false);
  const fontSize = s?.chat_font_size ?? 16;

  const underlineLinksVal = s?.underline_links ?? 0;

  async function patch(p: Partial<Settings>) {
    if (!s) return;
    const prev = s;
    const next = { ...s, ...p };
    setS(next);
    // Optimistically merge the change into the SHARED settings cache (no
    // revalidate) so every live consumer — DensityProvider (CSS vars/attrs) and
    // MessageList (compact prop) — reflects it immediately, not after the
    // post-PATCH refetch. Merges into the current full object so other fields
    // (theme, etc.) are preserved.
    void mutate(
      USER_ENDPOINTS.settings,
      (current?: Record<string, unknown>) => ({ ...(current ?? {}), ...p }),
      { revalidate: false },
    );
    try {
      await mutationFetcher(USER_ENDPOINTS.settings, { method: "PATCH", body: p });
      await mutate(USER_ENDPOINTS.settings);
    } catch (err) {
      // Roll back optimistic state (local + shared cache) on save failure.
      setS(prev);
      void mutate(
        USER_ENDPOINTS.settings,
        (current?: Record<string, unknown>) => ({ ...(current ?? {}), ...prev }),
        { revalidate: false },
      );
      console.error("Failed to save accessibility setting", err);
    }
  }

  // Stable refs for each sub-section anchor
  const textReadabilityRef  = React.useRef<HTMLDivElement>(null);
  const visualDensityRef    = React.useRef<HTMLDivElement>(null);
  const colourContrastRef   = React.useRef<HTMLDivElement>(null);
  const reducedMotionRef    = React.useRef<HTMLDivElement>(null);
  const audioScreenRef      = React.useRef<HTMLDivElement>(null);

  const sectionRefs: Record<AccessibilitySubSection, React.RefObject<HTMLDivElement | null>> = useMemo(() => ({
    "text-readability": textReadabilityRef,
    "visual-density":   visualDensityRef,
    "colour-contrast":  colourContrastRef,
    "reduced-motion":   reducedMotionRef,
    "audio-screen":     audioScreenRef,
  }), [textReadabilityRef, visualDensityRef, colourContrastRef, reducedMotionRef, audioScreenRef]);

  // While a programmatic scroll (click-nav / search deep-link) is in flight,
  // the scroll-spy is suppressed so intermediate sections passing through the
  // observer band can't hijack the jump. Mirrors AccountContent's pattern.
  const isScrollingToRef = React.useRef(false);

  // Scroll-spy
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
          const id = visible[0].target.getAttribute("data-section") as AccessibilitySubSection;
          if (id) onSubSectionChange(id);
        }
      },
      { root: container, rootMargin: "-20% 0px -60% 0px", threshold: 0 },
    );

    Object.values(sectionRefs).forEach((ref) => {
      if (ref.current) observer.observe(ref.current);
    });

    return () => observer.disconnect();
  }, [scrollContainerRef, onSubSectionChange, sectionRefs]);

  // Click-nav
  const lastClickedRef = React.useRef<AccessibilitySubSection | null>(null);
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

  function toggleRow(
    label: string,
    field: string,
    value: number,
    subtitle?: React.ReactNode,
    disabled = false,
    alwaysIndicator = false,
  ) {
    return (
      <FilterRow terms={[label, typeof subtitle === "string" ? subtitle : undefined]}>
        <div className={styles.msgToggleRow}>
          <div className={`${styles.msgToggleLeft} ${disabled ? styles.msgToggleLeftDisabled : ""}`}>
            <span className={styles.msgToggleLabel}>{label}</span>
            {subtitle && <span className={styles.msgToggleSubtitle}>{subtitle}</span>}
          </div>
          <ToggleSwitch
            checked={value === 1}
            onChange={(val) => patch({ [field]: val ? 1 : 0 })}
            disabled={disabled}
            label={label}
            alwaysIndicator={alwaysIndicator}
          />
        </div>
      </FilterRow>
    );
  }

  const displayNameStyles = s?.display_name_styles ?? 1;
  const filterQuery = useSettingsFilterQuery();

  return (
    <div className={styles.appearanceWrap}>

      {/* Sticky preview — hidden while searching (decorative, not a setting). */}
      {!filterQuery && (
        <div className={styles.accStickyPreview}>
          <AccessibilityPreview fontSize={fontSize} underlineLinks={underlineLinksVal === 1} />
        </div>
      )}

      <div className={styles.accScrollBody}>

      {/* ══ TEXT READABILITY ══ */}
      <FilterRow terms={["Text Readability", "font size", "readability", "Text size in chat", "Always underline links", "Display Name Styles"]}>
      <div ref={sectionRefs["text-readability"]} data-section="text-readability" className={styles.apAnchor}>
        <h2 className={styles.sectionHeading}>Text Readability</h2>

        <FilterRow terms={["Text size in chat", "font size", "chat font"]}>
        <div className={styles.accSettingBlock}>
          <p className={`${styles.msgToggleLabel} ${styles.labelBold}`}>Text size in chat</p>
          <p className={styles.msgToggleSubtitle}>Adjust the size of the chat font.</p>
          <FontSlider value={fontSize} onChange={(v) => patch({ chat_font_size: v })} />
        </div>
        </FilterRow>

        {s && (
          <>
            {toggleRow("Always underline links", "underline_links", underlineLinksVal, "Make links stand out more.")}
            {/* Disabled: this clone has no custom display-name font/effect substrate
                to gate, so the control is shown disabled (kept on so role-colour
                name styling continues to work). */}
            {toggleRow(
              "Display Name Styles",
              "display_name_styles",
              displayNameStyles,
              "Enable display name styles – including font, effect and colour – across Discord.",
              true,
            )}
          </>
        )}
      </div>
      </FilterRow>

      {/* ══ VISUAL DENSITY ══ */}
      <FilterRow terms={["Visual Density", "density", "spacing", "UI Density", "compact", "spacious", "Chat Message Display", "Space Between Message Groups"]}>
      <div ref={sectionRefs["visual-density"]} data-section="visual-density" className={styles.apAnchor}>
        {!filterQuery && <div className={styles.apSectionDivider} />}
        <h2 className={styles.sectionHeading}>Visual Density</h2>

        {s && (
          <>
            <FilterRow terms={["UI Density", "compact", "default", "spacious"]}>
            <RadioGroup
              label="UI Density"
              description="Adjust the space between server, channel and member lists."
              value={s.ui_density}
              options={[
                { value: "compact", label: "Compact" },
                { value: "default", label: "Default" },
                { value: "spacious", label: "Spacious" },
              ]}
              onChange={(v) => patch({ ui_density: v })}
            />
            </FilterRow>

            <FilterRow terms={["Chat Message Display", "cozy", "compact messages"]}>
            <RadioGroup
              label="Chat Message Display"
              description="Change the appearance of chat messages."
              value={s.chat_display}
              options={[
                { value: "default", label: "Default" },
                { value: "compact", label: "Compact" },
              ]}
              // Switching display mode resets the group spacing to that mode's
              // default — Compact = 0px, Default (cozy) = 16px — like Discord.
              onChange={(v) =>
                patch({ chat_display: v, message_group_spacing: v === "compact" ? 0 : 16 })
              }
            />
            </FilterRow>

            <FilterRow terms={["Space Between Message Groups", "message spacing"]}>
            <SpacingSlider
              value={s.message_group_spacing}
              onChange={(v) => patch({ message_group_spacing: v })}
            />
            </FilterRow>
          </>
        )}
      </div>
      </FilterRow>

      {/* ══ COLOUR & CONTRAST ══ */}
      <FilterRow terms={["Colour & Contrast", "color contrast", "saturation", "high contrast", "role colours", "Saturation", "Apply saturation setting to custom colours", "Enable High Contrast Mode", "Role Colours", "Show on/off indicators"]}>
      <div ref={sectionRefs["colour-contrast"]} data-section="colour-contrast" className={styles.apAnchor}>
        {!filterQuery && <div className={styles.apSectionDivider} />}
        <h2 className={styles.sectionHeading}>Colour &amp; Contrast</h2>

        {s && (
          <>
            <FilterRow terms={["Saturation", "colour saturation", "color saturation"]}>
            <SaturationSlider
              value={s.saturation}
              onChange={(v) => patch({ saturation: v })}
            />
            </FilterRow>

            {toggleRow(
              "Apply saturation setting to custom colours",
              "saturation_custom_colours",
              s.saturation_custom_colours,
              "Apply the above setting to custom colour choices, like role colours.",
            )}

            {toggleRow(
              "Enable High Contrast Mode",
              "high_contrast",
              s.high_contrast,
              "Enhance visibility with bold colours and sharp contrast.",
            )}

            {/* Role Colours dropdown row */}
            <FilterRow terms={["Role Colours", "role colors", "in names", "everywhere", "nowhere"]}>
            <div className={styles.msgToggleRow}>
              <div className={styles.msgToggleLeft}>
                <span className={styles.msgToggleLabel}>Role Colours</span>
                <span className={styles.msgToggleSubtitle}>
                  Choose how you would like role colours to be displayed.
                </span>
              </div>
              <div className={styles.msgDropdownWrap}>
                <button
                  type="button"
                  className={`${styles.msgDropdownBtn} ${roleColoursOpen ? styles.msgDropdownBtnOpen : ""}`}
                  onClick={() => setRoleColoursOpen((p) => !p)}
                  aria-haspopup="listbox"
                  aria-expanded={roleColoursOpen}
                >
                  <span>
                    {s.role_colours === "everywhere"
                      ? "Next to names"
                      : s.role_colours === "nowhere"
                        ? "Don't show role colours"
                        : "In names"}
                  </span>
                  <ChevronDownIcon
                    className={`${styles.msgDropdownChevron} ${roleColoursOpen ? styles.msgDropdownChevronOpen : ""}`}
                    width={18}
                    height={18}
                  />
                </button>
                {roleColoursOpen && (
                  <div className={styles.msgDropdownMenu} role="listbox">
                    {([
                      { value: "names", label: "In names" },
                      { value: "everywhere", label: "Next to names" },
                      { value: "nowhere", label: "Don't show role colours" },
                    ] as const).map((opt) => {
                      const selected = s.role_colours === opt.value;
                      return (
                        <button
                          key={opt.value}
                          role="option"
                          aria-selected={selected}
                          className={`${styles.msgDropdownOption} ${selected ? styles.msgDropdownOptionActive : ""}`}
                          onClick={() => {
                            patch({ role_colours: opt.value });
                            setRoleColoursOpen(false);
                          }}
                        >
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

            {toggleRow(
              "Show on/off indicators",
              "onoff_indicators",
              s.onoff_indicators,
              "On forms, menus and settings, on/off toggles will have icons.",
              false,
              // This toggle always previews the on/off glyph, even when the
              // setting is off — matching Discord.
              true,
            )}

            {!filterQuery && (<>
            <p className={styles.apRelatedTitle}>Related Settings</p>
            <button type="button" className={styles.apRelatedRow} onClick={() => onNavigateSection?.("appearance")}>
              <AppearanceIcon className={styles.apRelatedIcon} width={32} height={32} />
              <div className={styles.apRelatedText}>
                <span className={styles.apRelatedLabel}>Appearance</span>
                <span className={styles.apRelatedDesc}>Change your app theme</span>
              </div>
              <ChevronRightIcon className={styles.apRelatedChevron} width={20} height={20} />
            </button>
            </>)}
          </>
        )}
      </div>
      </FilterRow>

      {/* ══ REDUCED MOTION ══ */}
      <FilterRow terms={["Reduced Motion", "animations", "gifs", "motion", "Enable Reduced Motion", "Sync with computer setting", "Play GIFs when Discord is focused", "Play animated emojis", "Play sticker animations"]}>
      <div
        ref={sectionRefs["reduced-motion"]}
        data-section="reduced-motion"
        className={`${styles.apAnchor} ${styles.accSectionDisabled}`}
        aria-disabled="true"
      >
        {!filterQuery && <div className={styles.apSectionDivider} />}
        <h2 className={styles.sectionHeading}>Reduced Motion</h2>

        {s && (
          <>
            {toggleRow(
              "Enable Reduced Motion",
              "reduced_motion",
              s.reduced_motion,
              <>
                Reduce the amount and intensity of animations, hover effects and other moving effects.{" "}
                <a
                  className={styles.accLearnMore}
                  href="#"
                  target="_blank"
                  rel="noreferrer"
                >
                  Learn more
                </a>
                .
              </>,
            )}

            {toggleRow("Sync with computer setting", "sync_reduced_motion", s.sync_reduced_motion)}
            {toggleRow("Play GIFs when Discord is focused", "play_gifs", s.play_gifs)}
            {toggleRow("Play animated emojis", "play_animated_emojis", s.play_animated_emojis)}

            <FilterRow terms={["Play sticker animations", "animate stickers", "always animate", "never animate"]}>
            <RadioGroup
              label="Play sticker animations"
              value={s.sticker_animations}
              options={[
                { value: "always", label: "Always animate" },
                {
                  value: "interaction",
                  label: "Animate on interaction",
                  description:
                    "On the desktop client, stickers will animate on hover or focus. On mobile clients, stickers will animate on long-press.",
                },
                { value: "never", label: "Never animate" },
              ]}
              onChange={(v) => patch({ sticker_animations: v })}
            />
            </FilterRow>
          </>
        )}
      </div>
      </FilterRow>

      {/* ══ AUDIO & SCREEN READER ══ */}
      <FilterRow terms={["Audio & Screen Reader", "tts", "text to speech", "screen reader", "Text-to-speech rate", "Show image descriptions", "Use the legacy chat input"]}>
      <div
        ref={sectionRefs["audio-screen"]}
        data-section="audio-screen"
        className={`${styles.apAnchor} ${styles.accSectionDisabled}`}
        aria-disabled="true"
      >
        {!filterQuery && <div className={styles.apSectionDivider} />}
        <h2 className={styles.sectionHeading}>Audio &amp; Screen Reader</h2>

        {s && (
          <>
            <FilterRow terms={["Text-to-speech rate", "tts rate", "speech speed", "preview"]}>
            <TtsRateSlider
              value={s.tts_rate}
              onChange={(v) => patch({ tts_rate: v })}
            />

            <div className={styles.vdBlock}>
              <button
                type="button"
                className={styles.accTtsPreviewBtn}
                onClick={() => {
                  if (typeof window === "undefined" || !window.speechSynthesis) return;
                  const u = new SpeechSynthesisUtterance(
                    "This is a preview of text-to-speech.",
                  );
                  u.rate = 0.5 + s.tts_rate * 0.2;
                  window.speechSynthesis.cancel();
                  window.speechSynthesis.speak(u);
                }}
              >
                <PlayIcon width={14} height={14} />
                Preview
              </button>
            </div>
            </FilterRow>

            {toggleRow(
              "Show image descriptions",
              "show_image_descriptions",
              s.show_image_descriptions,
              "Image descriptions are used to describe images for screen readers.",
            )}

            {toggleRow(
              "Use the legacy chat input",
              "legacy_chat_input",
              s.legacy_chat_input,
              "Disables most chat features but may work better with screen readers.",
            )}
          </>
        )}
      </div>
      </FilterRow>

      <div className={styles.spacer60} />
      </div> {/* end accScrollBody */}
    </div>
  );
}
