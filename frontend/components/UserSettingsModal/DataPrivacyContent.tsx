"use client";

import React, { useEffect, useRef, useState } from "react";
import useSWR, { mutate as swrMutate } from "swr";
import ToggleSwitch from "@/components/common/ToggleSwitch/ToggleSwitch";
import { ChevronRightLargeIcon, FriendsIcon } from "@/components/icons";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { USER_ENDPOINTS } from "@/api/endpoints";
import type { DataPrivacySubSection } from "./UserSettingsModal";
import { FilterRow, useSettingsFilterQuery } from "./settingsFilter";
import styles from "./UserSettingsModal.module.css";

/** Anchor ids consumed by both the scroll-to-section effect and the
 *  IntersectionObserver that syncs the sidebar as the user scrolls. */
const SUB_SECTION_ANCHORS: Record<DataPrivacySubSection, string> = {
  "uses-your-data":    "dp-uses-your-data",
  "profile-privacy":   "dp-profile-privacy",
  "request-your-data": "dp-request-your-data",
};

interface DataPrivacyContentProps {
  activeSubSection:    DataPrivacySubSection;
  onSubSectionChange:  (next: DataPrivacySubSection) => void;
  scrollContainerRef:  React.RefObject<HTMLDivElement | null>;
}

type ProfileVisibility = "all_servers" | "small_servers" | "friends_only";

interface DataPrivacyPrefs {
  use_data_to_improve_discord:        boolean;
  personalize_sponsored_activity:     boolean;
  personalize_sponsored_third_party:  boolean;
  personalize_discord_experience:     boolean;
  allow_voice_in_clips:               boolean;
  profile_visibility:                 ProfileVisibility;
}

const DEFAULT_PREFS: DataPrivacyPrefs = {
  use_data_to_improve_discord:        true,
  personalize_sponsored_activity:     true,
  personalize_sponsored_third_party:  true,
  personalize_discord_experience:     true,
  allow_voice_in_clips:               true,
  profile_visibility:                 "all_servers",
};

const VISIBILITY_VALUES: readonly ProfileVisibility[] = ["all_servers", "small_servers", "friends_only"] as const;

interface UserSettingsData {
  preferences: Record<string, unknown>;
}

function asBool(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}
function asVisibility(v: unknown, fallback: ProfileVisibility): ProfileVisibility {
  return typeof v === "string" && (VISIBILITY_VALUES as readonly string[]).includes(v)
    ? (v as ProfileVisibility)
    : fallback;
}

function parsePrefs(raw: unknown): DataPrivacyPrefs {
  const dp = ((raw ?? {}) as Record<string, unknown>).data_privacy as
    | Record<string, unknown>
    | undefined;
  if (!dp || typeof dp !== "object") return DEFAULT_PREFS;
  return {
    use_data_to_improve_discord:       asBool(dp.use_data_to_improve_discord,       DEFAULT_PREFS.use_data_to_improve_discord),
    personalize_sponsored_activity:    asBool(dp.personalize_sponsored_activity,    DEFAULT_PREFS.personalize_sponsored_activity),
    personalize_sponsored_third_party: asBool(dp.personalize_sponsored_third_party, DEFAULT_PREFS.personalize_sponsored_third_party),
    personalize_discord_experience:    asBool(dp.personalize_discord_experience,    DEFAULT_PREFS.personalize_discord_experience),
    allow_voice_in_clips:              asBool(dp.allow_voice_in_clips,              DEFAULT_PREFS.allow_voice_in_clips),
    profile_visibility:                asVisibility(dp.profile_visibility,          DEFAULT_PREFS.profile_visibility),
  };
}

type DataPrivacyKey = keyof Omit<DataPrivacyPrefs, "profile_visibility">;

interface ToggleRow {
  key:        DataPrivacyKey;
  label:      string;
  /** Either a plain description string or a JSX block (e.g. with a Learn more link). */
  desc:       React.ReactNode;
  /** Extra search terms (synonyms). Mirrors the curated keywords in searchIndex.ts
   *  so in-content filtering stays in sync with the nav-section filter — needed
   *  because `desc` is JSX and can't contribute searchable text. */
  keywords?:  string[];
}

const TOGGLE_ROWS: ToggleRow[] = [
  {
    key:   "use_data_to_improve_discord",
    label: "Use data to improve Discord",
    keywords: ["improve", "analytics"],
    desc:  (
      <>
        Allows us to use and process your information to understand and improve our services.{" "}
        <span className={`${styles.csLink} ${styles.csLinkDisabled}`}>
          Learn more
        </span>
      </>
    ),
  },
  {
    key:   "personalize_sponsored_activity",
    label: "Use my Discord activity to personalize Sponsored Content",
    keywords: ["ads", "sponsored", "quests"],
    desc:  (
      <>
        Allows us to personalize Sponsored Content, like Quests, using your Discord activity, such as the games you play.
        If you opt out you may still see Quests, but they won&apos;t be personalized.{" "}
        <span className={`${styles.csLink} ${styles.csLinkDisabled}`}>
          Learn more
        </span>
      </>
    ),
  },
  {
    key:   "personalize_sponsored_third_party",
    label: "Use third-party data to personalize Sponsored Content",
    keywords: ["advertisers", "third party"],
    desc:  (
      <>
        Allows us to personalize Sponsored Content, like Quests, using data we receive from advertisers and third-party data providers.
        If you opt out, you may still see Quests, but they won&apos;t be personalized using data from third parties.{" "}
        <span className={`${styles.csLink} ${styles.csLinkDisabled}`}>
          Learn more
        </span>
      </>
    ),
  },
  {
    key:   "personalize_discord_experience",
    label: "Use data to personalize my Discord experience",
    keywords: ["personalize"],
    desc:  (
      <>
        Allows us to use information, such as who you talk to and what games you play, to personalize Discord for you.{" "}
        <span className={`${styles.csLink} ${styles.csLinkDisabled}`}>
          Learn more
        </span>
      </>
    ),
  },
  {
    key:   "allow_voice_in_clips",
    label: "Allow my voice to be recorded in Clips",
    keywords: ["clips", "voice recording"],
    desc:  "By turning on this setting, your voice may be included when someone in the same voice channel uses Clips.",
  },
];

const VISIBILITY_ROWS: { value: ProfileVisibility; label: string; desc: string }[] = [
  {
    value: "all_servers",
    label: "Friends & All Servers",
    desc:  "Your full profile is visible to friends and any server you join.",
  },
  {
    value: "small_servers",
    label: "Friends & Small Servers Only",
    desc:  "Your full profile is visible to friends and any server you join with 200 or fewer members. Everyone else sees a limited version.",
  },
  {
    value: "friends_only",
    label: "Friends Only",
    desc:  "Your full profile is visible to friends. Everyone else sees a limited version.",
  },
];

export default function DataPrivacyContent({
  activeSubSection,
  onSubSectionChange,
  scrollContainerRef,
}: DataPrivacyContentProps) {
  /* ── Persisted preferences (loaded on mount, auto-saved on change) ─── */
  const { data: settings } = useSWR<UserSettingsData>(USER_ENDPOINTS.settings, fetcher);
  const [prefs, setPrefs] = useState<DataPrivacyPrefs>(DEFAULT_PREFS);
  const [hydrated, setHydrated] = useState(false);
  const filterQuery = useSettingsFilterQuery();

  /* ── Scroll-on-sidebar-click ────────────────────────────────────────
   * When the user clicks a sub-section in the sidebar, scroll its heading
   * into view inside the modal's scroll container. The `isScrollingToRef`
   * latch suppresses the IntersectionObserver below from immediately
   * overriding the sidebar selection mid-scroll.
   * ────────────────────────────────────────────────────────────────── */
  const isScrollingToRef = useRef(false);
  useEffect(() => {
    const anchorId = SUB_SECTION_ANCHORS[activeSubSection];
    const container = scrollContainerRef.current;
    const target = container?.querySelector<HTMLElement>(`#${anchorId}`);
    if (!container || !target) return;
    isScrollingToRef.current = true;
    container.scrollTo({
      top: target.offsetTop - container.offsetTop - 24,
      behavior: "smooth",
    });
    // Re-arm the observer after the smooth scroll settles.
    const t = setTimeout(() => {
      isScrollingToRef.current = false;
    }, 600);
    return () => clearTimeout(t);
  }, [activeSubSection, scrollContainerRef]);

  /* ── Observer: sync sidebar as the user scrolls naturally ───────────
   * The heading whose top is nearest to the container's top edge wins;
   * ties are broken in favor of the heading already further down the page.
   * ────────────────────────────────────────────────────────────────── */
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const ids = Object.values(SUB_SECTION_ANCHORS);
    const headings = ids
      .map((id) => container.querySelector<HTMLElement>(`#${id}`))
      .filter((el): el is HTMLElement => el !== null);
    if (headings.length === 0) return;

    function pickActive(): DataPrivacySubSection | null {
      if (!container) return null;
      const topGuard = container.scrollTop + 80; // a heading counts as "active" once it crosses this band
      let candidate: DataPrivacySubSection | null = null;
      for (const h of headings) {
        if (h.offsetTop - container.offsetTop <= topGuard) {
          // Find the matching key for this heading id.
          const entry = (Object.entries(SUB_SECTION_ANCHORS) as [DataPrivacySubSection, string][])
            .find(([, anchorId]) => anchorId === h.id);
          if (entry) candidate = entry[0];
        }
      }
      return candidate;
    }

    function onScroll() {
      if (isScrollingToRef.current) return;
      const next = pickActive();
      if (next && next !== activeSubSection) onSubSectionChange(next);
    }

    container.addEventListener("scroll", onScroll, { passive: true });
    return () => container.removeEventListener("scroll", onScroll);
  }, [scrollContainerRef, activeSubSection, onSubSectionChange]);

  useEffect(() => {
    if (!settings || hydrated) return;
    setPrefs(parsePrefs(settings.preferences));
    setHydrated(true);
  }, [settings, hydrated]);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!hydrated || !settings) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      const nextPreferences = {
        ...(settings.preferences ?? {}),
        data_privacy: prefs,
      };
      void mutationFetcher<UserSettingsData>(USER_ENDPOINTS.settings, {
        method: "PATCH",
        body:   { preferences: nextPreferences },
      })
        .then((updated) => {
          void swrMutate(USER_ENDPOINTS.settings, updated, { revalidate: false });
        })
        .catch(() => {
          // Best-effort autosave; surface failures via the next user-driven mutation.
        });
    }, 350);
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, [prefs, hydrated, settings]);

  function setToggle(key: DataPrivacyKey, value: boolean) {
    setPrefs((p) => ({ ...p, [key]: value }));
  }
  function setVisibility(value: ProfileVisibility) {
    setPrefs((p) => ({ ...p, profile_visibility: value }));
  }

  return (
    <div className={styles.contentSocialWrap}>
      {/* ── How Discord Uses Your Data ── */}
      <FilterRow terms={["How Discord Uses Your Data", "data collection", "personalize", "sponsored content", ...TOGGLE_ROWS.flatMap((r) => [r.label, ...(r.keywords ?? []), typeof r.desc === "string" ? r.desc : undefined]), "Use data to make Discord work", "basic service"]}>
      <h3 id={SUB_SECTION_ANCHORS["uses-your-data"]} className={styles.csSectionTitle}>
        How Discord Uses Your Data
      </h3>

      {TOGGLE_ROWS.map((row) => (
        <FilterRow key={row.key} terms={[row.label, ...(row.keywords ?? []), typeof row.desc === "string" ? row.desc : undefined]}>
        <div className={styles.csToggleRow}>
          <div className={styles.csToggleLabels}>
            <span className={styles.csToggleLabel}>{row.label}</span>
            <span className={styles.csToggleDesc}>{row.desc}</span>
          </div>
          <ToggleSwitch
            checked={prefs[row.key]}
            onChange={(v) => setToggle(row.key, v)}
            label={row.label}
          />
        </div>
        </FilterRow>
      ))}

      {/* Static informational block — no toggle. */}
      <FilterRow terms={["Use data to make Discord work", "basic service"]}>
      <div className={styles.csToggleRow}>
        <div className={styles.csToggleLabels}>
          <span className={styles.csToggleLabel}>Use data to make Discord work</span>
          <span className={styles.csToggleDesc}>
            We need to store and process some data in order to provide you the basic Discord service, such as your messages,
            what servers you&apos;re in and your Direct Messages. By using Discord, you allow us to provide this basic service.
            You can stop this by{" "}
            <span className={`${styles.csLink} ${styles.csLinkDisabled}`}>
              Disabling or Deleting your account
            </span>
            .
          </span>
        </div>
      </div>
      </FilterRow>
      </FilterRow>

      {!filterQuery && <div className={styles.dividerLine} />}

      {/* ── Profile Privacy ── */}
      <FilterRow terms={["Profile Privacy", "who can see profile", "share profile", "friends only", "Share my full profile with", ...VISIBILITY_ROWS.map((o) => o.label)]}>
      <h3 id={SUB_SECTION_ANCHORS["profile-privacy"]} className={styles.csSectionTitle}>
        Profile Privacy
      </h3>
      <p className={styles.dpSectionDesc}>
        Control who can see your profile info — like your bio and connected accounts.
      </p>

      <div className={styles.csBlock}>
        <div className={styles.csBlockHeader}>
          <span className={styles.csBlockTitle}>Share my full profile with</span>
        </div>

        <div className={styles.csRadioGroup}>
          {VISIBILITY_ROWS.map((opt) => (
            <label key={opt.value} className={styles.csRadioRow}>
              <input
                type="radio"
                name="data_privacy_visibility"
                value={opt.value}
                checked={prefs.profile_visibility === opt.value}
                onChange={() => setVisibility(opt.value)}
                className={styles.csRadioInput}
              />
              <span
                className={`${styles.csRadio} ${prefs.profile_visibility === opt.value ? styles.csRadioChecked : ""}`}
                aria-hidden="true"
              >
                {prefs.profile_visibility === opt.value && <span className={styles.csRadioDot} />}
              </span>
              <span className={styles.csRadioText}>
                <span className={styles.csRadioLabel}>{opt.label}</span>
                <span className={styles.csRadioDesc}>{opt.desc}</span>
              </span>
            </label>
          ))}
        </div>
      </div>

      {!filterQuery && (
      /* Related Settings → Activity Privacy (decorative link card) */
      <div className={styles.dpRelatedSettings}>
        <h4 className={styles.dpRelatedHeading}>Related Settings</h4>
        <button
          type="button"
          className={styles.dpRelatedCard}
          disabled
          aria-disabled="true"
          title="Activity Privacy sub-screen isn't implemented in this build"
        >
          <span className={styles.dpRelatedIcon}>
            <FriendsIcon width={24} height={24} />
          </span>
          <span className={styles.dpRelatedTextWrap}>
            <span className={styles.dpRelatedTitle}>Activity Privacy</span>
            <span className={styles.dpRelatedDesc}>Controls who can see your activity across servers.</span>
          </span>
          <ChevronRightLargeIcon className={styles.dpRelatedChevron} width={20} height={20} />
        </button>
      </div>
      )}
      </FilterRow>

      {!filterQuery && <div className={styles.dividerLine} />}

      {/* ── Request Your Data ── */}
      <FilterRow terms={["Request Your Data", "download data", "export data", "data request", "gdpr", "Request all of my data"]}>
      <h3 id={SUB_SECTION_ANCHORS["request-your-data"]} className={styles.csSectionTitle}>
        Request Your Data
      </h3>

      <div className={styles.csBlock}>
        <div className={styles.csBlockHeader}>
          <span className={styles.csBlockTitle}>Request all of my data</span>
          <p className={styles.csBlockDesc}>
            <span className={`${styles.csLink} ${styles.csLinkDisabled}`}>
              Learn more
            </span>
          </p>
        </div>
        <button
          type="button"
          className={styles.dpRequestBtn}
          // aria-disabled (not the native `disabled` attribute) so the button
          // still receives hover and shows the `not-allowed` cursor; it carries
          // no onClick, so it stays functionally inert.
          aria-disabled="true"
          title="Data export isn't implemented in this build"
        >
          Request Data
        </button>
      </div>
      </FilterRow>

      <div className={styles.spacer40} />
    </div>
  );
}
