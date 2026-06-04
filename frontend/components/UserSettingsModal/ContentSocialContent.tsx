"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import useSWR, { mutate as swrMutate } from "swr";
import {
  EyeIcon,
  BlockIcon,
  ChevronDownIcon,
  DiscordLogoIcon,
  PictureIcon,
  CheckCircleIcon,
  CheckIcon,
} from "@/components/icons";
import ToggleSwitch from "@/components/common/ToggleSwitch/ToggleSwitch";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS, USER_ENDPOINTS } from "@/api/endpoints";
import BlockedIgnoredAccounts from "./sections/BlockedIgnoredAccounts";
import styles from "./UserSettingsModal.module.css";

interface GuildData {
  server_id: number;
  name: string;
  icon_url: string | null;
}

type ScopeId = "all" | number;

/* ── Persisted shape ─────────────────────────────────────────────────────── */

interface SensitiveSet {
  dmFriends:      SensitiveFilterValue;
  dmOthers:       SensitiveFilterValue;
  serverChannels: SensitiveFilterValue;
}

/** Per-server override. Any unset key falls back to either global or `true`. */
interface ServerScopePrefs {
  dms_from_members?:   boolean;
  message_requests?:   boolean;
  share_my_activity?:  boolean;
  activity_joining?:   boolean;
}

interface ContentSocialPrefs {
  sensitive: { mature: SensitiveSet; graphic: SensitiveSet };
  dm_spam_filter: SpamFilterValue;
  age_restricted_apps: boolean;
  age_restricted_servers_ios: boolean;
  social_global:     { dms_from_members: boolean; message_requests: boolean };
  social_per_server: Record<string, ServerScopePrefs>;
  friend_requests:   { everyone: boolean; friend_of_friends: boolean; server_members: boolean };
}

const DEFAULT_SENSITIVE_SET: SensitiveSet = {
  dmFriends:      "show",
  dmOthers:       "block",
  serverChannels: "show",
};

const DEFAULT_PREFS: ContentSocialPrefs = {
  sensitive: {
    mature:  { ...DEFAULT_SENSITIVE_SET },
    graphic: { ...DEFAULT_SENSITIVE_SET },
  },
  dm_spam_filter:             "filter-non-friends",
  age_restricted_apps:        false,
  age_restricted_servers_ios: false,
  social_global:              { dms_from_members: true, message_requests: true },
  social_per_server:          {},
  friend_requests:            { everyone: true, friend_of_friends: true, server_members: true },
};

/** Default for the two server-only toggles when no per-server override exists. */
const PER_SERVER_ONLY_DEFAULT = true;

/** Backend response — only the bits we care about. */
interface UserSettingsData {
  user_id: number;
  preferences: Record<string, unknown>;
}

const FILTER_VALUES: readonly SensitiveFilterValue[] = ["show", "blur", "block"] as const;
function isFilterValue(v: unknown): v is SensitiveFilterValue {
  return typeof v === "string" && (FILTER_VALUES as readonly string[]).includes(v);
}

const SPAM_VALUES: readonly SpamFilterValue[] = ["filter-all", "filter-non-friends", "do-not-filter"] as const;
function isSpamValue(v: unknown): v is SpamFilterValue {
  return typeof v === "string" && (SPAM_VALUES as readonly string[]).includes(v);
}

function asBool(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}
function asFilter(v: unknown, fallback: SensitiveFilterValue): SensitiveFilterValue {
  return isFilterValue(v) ? v : fallback;
}
function asSensitiveSet(raw: unknown, fallback: SensitiveSet): SensitiveSet {
  const r = (raw ?? {}) as Record<string, unknown>;
  return {
    dmFriends:      asFilter(r.dmFriends,      fallback.dmFriends),
    dmOthers:       asFilter(r.dmOthers,       fallback.dmOthers),
    serverChannels: asFilter(r.serverChannels, fallback.serverChannels),
  };
}

function asServerScope(raw: unknown): ServerScopePrefs {
  const r = (raw ?? {}) as Record<string, unknown>;
  const out: ServerScopePrefs = {};
  if (typeof r.dms_from_members  === "boolean") out.dms_from_members  = r.dms_from_members;
  if (typeof r.message_requests  === "boolean") out.message_requests  = r.message_requests;
  if (typeof r.share_my_activity === "boolean") out.share_my_activity = r.share_my_activity;
  if (typeof r.activity_joining  === "boolean") out.activity_joining  = r.activity_joining;
  return out;
}

/** Coerce an unknown JSON blob back into our typed shape, falling back to defaults. */
function parsePrefs(raw: unknown): ContentSocialPrefs {
  const cs = ((raw ?? {}) as Record<string, unknown>).content_social as
    | Record<string, unknown>
    | undefined;
  if (!cs || typeof cs !== "object") return DEFAULT_PREFS;
  const sensitiveRaw = (cs.sensitive ?? {}) as Record<string, unknown>;
  const socialRaw    = (cs.social_global ?? {}) as Record<string, unknown>;
  const perServerRaw = (cs.social_per_server ?? {}) as Record<string, unknown>;
  const friendsRaw   = (cs.friend_requests ?? {}) as Record<string, unknown>;
  const perServer: Record<string, ServerScopePrefs> = {};
  for (const [sid, val] of Object.entries(perServerRaw)) {
    perServer[sid] = asServerScope(val);
  }
  return {
    sensitive: {
      mature:  asSensitiveSet(sensitiveRaw.mature,  DEFAULT_PREFS.sensitive.mature),
      graphic: asSensitiveSet(sensitiveRaw.graphic, DEFAULT_PREFS.sensitive.graphic),
    },
    dm_spam_filter:             isSpamValue(cs.dm_spam_filter) ? cs.dm_spam_filter : DEFAULT_PREFS.dm_spam_filter,
    age_restricted_apps:        asBool(cs.age_restricted_apps,        DEFAULT_PREFS.age_restricted_apps),
    age_restricted_servers_ios: asBool(cs.age_restricted_servers_ios, DEFAULT_PREFS.age_restricted_servers_ios),
    social_global: {
      dms_from_members: asBool(socialRaw.dms_from_members, DEFAULT_PREFS.social_global.dms_from_members),
      message_requests: asBool(socialRaw.message_requests, DEFAULT_PREFS.social_global.message_requests),
    },
    social_per_server: perServer,
    friend_requests: {
      everyone:          asBool(friendsRaw.everyone,          DEFAULT_PREFS.friend_requests.everyone),
      friend_of_friends: asBool(friendsRaw.friend_of_friends, DEFAULT_PREFS.friend_requests.friend_of_friends),
      server_members:    asBool(friendsRaw.server_members,    DEFAULT_PREFS.friend_requests.server_members),
    },
  };
}

type SensitiveFilterValue = "show" | "blur" | "block";
type SpamFilterValue = "filter-all" | "filter-non-friends" | "do-not-filter";
type ContentTab = "discord" | "connected-games";

const FILTER_OPTIONS: { value: SensitiveFilterValue; label: string; Icon: React.ComponentType<{ className?: string; width?: number; height?: number }> }[] = [
  { value: "show",  label: "Show",  Icon: EyeIcon },
  { value: "blur",  label: "Blur",  Icon: PictureIcon },
  { value: "block", label: "Block", Icon: BlockIcon },
];

function getFilterOption(value: SensitiveFilterValue) {
  return FILTER_OPTIONS.find((o) => o.value === value) ?? FILTER_OPTIONS[0];
}

type SensitiveCategory = keyof ContentSocialPrefs["sensitive"];
type SensitiveRowKey   = keyof SensitiveSet;

export default function ContentSocialContent() {
  const [activeTab, setActiveTab] = useState<ContentTab>("discord");
  const [activeFilterTab, setActiveFilterTab] = useState<SensitiveCategory>("mature");
  const [openDropdown, setOpenDropdown] = useState<SensitiveRowKey | null>(null);

  /* ── Persisted preferences (loaded on mount, auto-saved on change) ─── */
  const { data: settings } = useSWR<UserSettingsData>(USER_ENDPOINTS.settings, fetcher);
  const [prefs, setPrefs] = useState<ContentSocialPrefs>(DEFAULT_PREFS);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (!settings || hydrated) return;
    setPrefs(parsePrefs(settings.preferences));
    setHydrated(true);
  }, [settings, hydrated]);

  // Debounced autosave — PATCH the whole content_social namespace whenever prefs change.
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!hydrated || !settings) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      const nextPreferences = {
        ...(settings.preferences ?? {}),
        content_social: prefs,
      };
      void mutationFetcher<UserSettingsData>(USER_ENDPOINTS.settings, {
        method: "PATCH",
        body: { preferences: nextPreferences },
      })
        .then((updated) => {
          // Keep the SWR cache in sync without re-fetching.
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

  function setSensitive(category: SensitiveCategory, key: SensitiveRowKey, val: SensitiveFilterValue) {
    setPrefs((p) => ({
      ...p,
      sensitive: { ...p.sensitive, [category]: { ...p.sensitive[category], [key]: val } },
    }));
    setOpenDropdown(null);
  }
  function setSpam(v: SpamFilterValue) {
    setPrefs((p) => ({ ...p, dm_spam_filter: v }));
  }
  function setAgeApps(v: boolean) {
    setPrefs((p) => ({ ...p, age_restricted_apps: v }));
  }
  function setAgeServers(v: boolean) {
    setPrefs((p) => ({ ...p, age_restricted_servers_ios: v }));
  }
  function setSocialGlobal(patch: Partial<ContentSocialPrefs["social_global"]>) {
    setPrefs((p) => ({ ...p, social_global: { ...p.social_global, ...patch } }));
  }
  function setFriendReqs(patch: Partial<ContentSocialPrefs["friend_requests"]>) {
    setPrefs((p) => ({ ...p, friend_requests: { ...p.friend_requests, ...patch } }));
  }

  /** Read the currently-rendered value for a Social Permissions toggle.
   *  In "all" scope: reads social_global for the two shared toggles. The two
   *  server-only toggles are not rendered in "all" scope.
   *  In per-server scope: per-server override wins; falls back to social_global
   *  (for the two shared keys) or PER_SERVER_ONLY_DEFAULT (for the two
   *  server-only keys). */
  function getEffective(scope: ScopeId, key: keyof ServerScopePrefs): boolean {
    if (scope === "all") {
      if (key === "dms_from_members") return prefs.social_global.dms_from_members;
      if (key === "message_requests") return prefs.social_global.message_requests;
      return PER_SERVER_ONLY_DEFAULT;
    }
    const sid = String(scope);
    const override = prefs.social_per_server[sid]?.[key];
    if (typeof override === "boolean") return override;
    if (key === "dms_from_members") return prefs.social_global.dms_from_members;
    if (key === "message_requests") return prefs.social_global.message_requests;
    return PER_SERVER_ONLY_DEFAULT;
  }

  /** Write a Social Permissions toggle, routing to global or per-server based on
   *  the currently-selected scope. */
  function setEffective(scope: ScopeId, key: keyof ServerScopePrefs, value: boolean) {
    if (scope === "all") {
      if (key === "dms_from_members" || key === "message_requests") {
        setSocialGlobal({ [key]: value });
      }
      return;
    }
    const sid = String(scope);
    setPrefs((p) => ({
      ...p,
      social_per_server: {
        ...p.social_per_server,
        [sid]: { ...(p.social_per_server[sid] ?? {}), [key]: value },
      },
    }));
  }

  // Convenience aliases used in the JSX below.
  const filters = prefs.sensitive[activeFilterTab];

  // Social Permissions scope dropdown — searchable list of guilds + a synthetic "All servers" row.
  const { data: guilds } = useSWR<GuildData[]>(GUILD_ENDPOINTS.list, fetcher);
  const [selectedScope, setSelectedScope] = useState<ScopeId>("all");
  const [scopeOpen,     setScopeOpen]     = useState(false);
  const [scopeQuery,    setScopeQuery]    = useState("");
  const scopeRef = useRef<HTMLDivElement>(null);
  const scopeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!scopeOpen) return;
    function onMouseDown(e: MouseEvent) {
      if (scopeRef.current && !scopeRef.current.contains(e.target as Node)) {
        setScopeOpen(false);
        setScopeQuery("");
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setScopeOpen(false);
        setScopeQuery("");
      }
    }
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [scopeOpen]);

  const selectedGuild = selectedScope === "all"
    ? null
    : (guilds ?? []).find((g) => g.server_id === selectedScope) ?? null;
  const currentScopeName = selectedGuild?.name ?? "All servers";

  const normalizedQuery = scopeQuery.trim().toLowerCase();
  const showAllServersRow = normalizedQuery === "" || "all servers".includes(normalizedQuery);
  const filteredGuilds = useMemo(() => {
    if (!guilds) return [];
    if (!normalizedQuery) return guilds;
    return guilds.filter((g) => g.name.toLowerCase().includes(normalizedQuery));
  }, [guilds, normalizedQuery]);

  function chooseScope(id: ScopeId) {
    setSelectedScope(id);
    setScopeOpen(false);
    setScopeQuery("");
  }

  function openScope() {
    if (!scopeOpen) setScopeOpen(true);
    // focus on the next tick so React has rendered the input
    queueMicrotask(() => scopeInputRef.current?.focus());
  }

  const filterRows: { key: SensitiveRowKey; label: string }[] = [
    { key: "dmFriends",      label: "Direct messages from friends" },
    { key: "dmOthers",       label: "Direct messages from others" },
    { key: "serverChannels", label: "Messages in server channels" },
  ];

  const currentFilterDesc =
    activeFilterTab === "mature"
      ? "Helps detect image-based media that may contain sexually explicit or suggestive material involving adults."
      : "Helps detect image-based media that may contain graphic violence or gore.";

  return (
    <div className={styles.contentSocialWrap}>
      {/* Top tabs: Discord | Connected Games */}
      <div className={styles.csTabs}>
        <button
          className={`${styles.csTab} ${activeTab === "discord" ? styles.csTabActive : ""}`}
          onClick={() => setActiveTab("discord")}
        >
          Discord
        </button>
        <button
          className={`${styles.csTab} ${activeTab === "connected-games" ? styles.csTabActive : ""}`}
          onClick={() => setActiveTab("connected-games")}
        >
          Connected Games
        </button>
      </div>

      {activeTab === "connected-games" && (
        <div className={styles.csEmptyCard}>
          <h3 className={styles.csEmptyTitle}>No games Connected</h3>
          <p className={styles.csEmptyDesc}>
            Want to connect a game to your account?{" "}
            <span className={`${styles.csLink} ${styles.csLinkDisabled}`}>
              Learn more
            </span>
          </p>
        </div>
      )}

      {activeTab === "discord" && (
        <>
          {/* ── Content section ── */}
          <h3 className={styles.csSectionTitle}>Content</h3>

          {/* Sensitive content filters */}
          <div className={styles.csBlock}>
            <div className={styles.csBlockHeader}>
              <div className={styles.csBlockTitleRow}>
                <h4 className={styles.csBlockTitle}>Sensitive content filters</h4>
              </div>
              <p className={styles.csBlockDesc}>
                Choose how you want to see image-based media detected by Discord&apos;s sensitive content filters.{" "}
                <span className={`${styles.csLink} ${styles.csLinkDisabled}`}>
                  Learn more
                </span>
              </p>
            </div>

            <div className={styles.csSensitiveGrid}>
              {/* Left column: filter type tabs */}
              <div className={styles.csFilterTabs}>
                <button
                  className={`${styles.csFilterTab} ${activeFilterTab === "mature" ? styles.csFilterTabActive : ""}`}
                  onClick={() => setActiveFilterTab("mature")}
                >
                  Mature Sexual Media
                </button>
                <button
                  className={`${styles.csFilterTab} ${activeFilterTab === "graphic" ? styles.csFilterTabActive : ""}`}
                  onClick={() => setActiveFilterTab("graphic")}
                >
                  Graphic Media
                </button>
              </div>

              {/* Right column: per-context dropdowns */}
              <div className={styles.csFilterDropdowns}>
                {filterRows.map((row) => {
                  const isOpen = openDropdown === row.key;
                  const current = getFilterOption(filters[row.key]);
                  const CurrentIcon = current.Icon;
                  return (
                    <div key={row.key} className={styles.csDropdownRow}>
                      <span className={styles.csDropdownLabel}>{row.label}</span>
                      <div className={styles.csDropdownWrap}>
                        <button
                          className={styles.csDropdownBtn}
                          onClick={() => setOpenDropdown(isOpen ? null : row.key)}
                          aria-haspopup="listbox"
                          aria-expanded={isOpen}
                        >
                          <span className={styles.csDropdownValue}>
                            <CurrentIcon className={styles.csDropdownIcon} width={16} height={16} />
                            <span className={styles.csDropdownText}>{current.label}</span>
                          </span>
                          <ChevronDownIcon
                            className={`${styles.csDropdownChevron} ${isOpen ? styles.csDropdownChevronOpen : ""}`}
                            width={18}
                            height={18}
                          />
                        </button>

                        {isOpen && (
                          <div className={styles.csDropdownMenu} role="listbox">
                            {FILTER_OPTIONS.map((opt) => {
                              const selected = filters[row.key] === opt.value;
                              return (
                                <button
                                  key={opt.value}
                                  className={`${styles.csDropdownOption} ${selected ? styles.csDropdownOptionActive : ""}`}
                                  role="option"
                                  aria-selected={selected}
                                  onClick={() => setSensitive(activeFilterTab, row.key, opt.value)}
                                >
                                  <span className={styles.csDropdownOptionLabel}>
                                    <opt.Icon className={styles.csDropdownIcon} width={16} height={16} />
                                    <span>{opt.label}</span>
                                  </span>
                                  {selected && (
                                    <CheckCircleIcon className={styles.csDropdownOptionCheck} width={20} height={20} />
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Description for active filter type */}
                <p className={styles.csFilterDesc}>{currentFilterDesc}</p>
              </div>
            </div>
          </div>

          <div className={styles.dividerLine} />

          {/* Direct Message spam */}
          <div className={styles.csBlock}>
            <div className={styles.csBlockHeader}>
              <h4 className={styles.csBlockTitle}>Direct Message spam</h4>
              <p className={styles.csBlockDesc}>
                Automatically send DMs that may contain spam into a separate spam inbox.{" "}
                <span className={`${styles.csLink} ${styles.csLinkDisabled}`}>
                  Learn more
                </span>
              </p>
            </div>

            <div className={styles.csRadioGroup}>
              {(
                [
                  { value: "filter-all",          label: "Filter all",             desc: "All DMs will be filtered for spam" },
                  { value: "filter-non-friends",   label: "Filter from non-friends", desc: "DMs from non-friends will be filtered for spam" },
                  { value: "do-not-filter",        label: "Do not filter",          desc: "DMs will not be filtered for spam" },
                ] as const
              ).map(({ value, label, desc }) => (
                <label key={value} className={styles.csRadioRow}>
                  <input
                    type="radio"
                    name="spam_filter"
                    value={value}
                    checked={prefs.dm_spam_filter === value}
                    onChange={() => setSpam(value)}
                    className={styles.csRadioInput}
                  />
                  <span className={`${styles.csRadio} ${prefs.dm_spam_filter === value ? styles.csRadioChecked : ""}`} aria-hidden="true">
                    {prefs.dm_spam_filter === value && <span className={styles.csRadioDot} />}
                  </span>
                  <span className={styles.csRadioText}>
                    <span className={styles.csRadioLabel}>{label}</span>
                    <span className={styles.csRadioDesc}>{desc}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          {/* Allow access to age-restricted commands from apps in DMs */}
          <div className={`${styles.csToggleRow} ${styles.csRowDisabled}`}>
            <div className={styles.csToggleLabels}>
              <span className={styles.csToggleLabel}>
                Allow access to age-restricted commands from apps in Direct Messages
              </span>
              <span className={styles.csToggleDesc}>
                This setting applies to all apps. Allows people 18+ to access commands marked as age-restricted in DMs
              </span>
            </div>
            <ToggleSwitch
              checked={prefs.age_restricted_apps}
              onChange={setAgeApps}
              disabled
              label="Allow access to age-restricted commands from apps in Direct Messages"
            />
          </div>

          {/* Allow access to age-restricted servers on iOS */}
          <div className={`${styles.csToggleRow} ${styles.csRowDisabled}`}>
            <div className={styles.csToggleLabels}>
              <span className={styles.csToggleLabel}>
                Allow access to age-restricted servers on iOS
              </span>
              <span className={styles.csToggleDesc}>
                After joining on desktop, view your servers for people 18+ on iOS devices
              </span>
            </div>
            <ToggleSwitch
              checked={prefs.age_restricted_servers_ios}
              onChange={setAgeServers}
              disabled
              label="Allow access to age-restricted servers on iOS"
            />
          </div>

          <div className={styles.dividerLine} />

          {/* ── Social Permissions ── */}
          <h3 className={styles.csSectionTitle}>Social Permissions</h3>

          {/* Server scope picker */}
          <div className={styles.csScopeRow}>
            <div
              ref={scopeRef}
              className={`${styles.csScopeBar} ${scopeOpen ? styles.csScopeBarOpen : ""}`}
              onClick={openScope}
              role="combobox"
              aria-haspopup="listbox"
              aria-expanded={scopeOpen}
              aria-controls="cs-scope-listbox"
            >
              <span className={styles.csScopeChip}>
                {selectedGuild
                  ? <ServerChip name={selectedGuild.name} iconUrl={selectedGuild.icon_url} size={18} />
                  : <DiscordLogoIcon width={18} height={18} />}
              </span>

              {scopeOpen ? (
                <input
                  ref={scopeInputRef}
                  type="text"
                  className={styles.csScopeInput}
                  value={scopeQuery}
                  onChange={(e) => setScopeQuery(e.target.value)}
                  placeholder={currentScopeName}
                  aria-label="Search servers"
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <span className={styles.csScopeLabel}>{currentScopeName}</span>
              )}

              <ChevronDownIcon
                className={`${styles.csScopeChevron} ${scopeOpen ? styles.csDropdownChevronOpen : ""}`}
                width={20}
                height={20}
              />

              {scopeOpen && (
                <div
                  id="cs-scope-listbox"
                  className={styles.csScopeMenu}
                  role="listbox"
                  onClick={(e) => e.stopPropagation()}
                >
                  {showAllServersRow && (
                    <button
                      type="button"
                      className={`${styles.csScopeOption} ${selectedScope === "all" ? styles.csScopeOptionActive : ""}`}
                      role="option"
                      aria-selected={selectedScope === "all"}
                      onClick={() => chooseScope("all")}
                    >
                      <span className={styles.csScopeOptionLabel}>
                        <span className={styles.csServerChip}>
                          <DiscordLogoIcon width={16} height={16} />
                        </span>
                        <span className={styles.csScopeOptionName}>All servers</span>
                      </span>
                      {selectedScope === "all" && (
                        <CheckIcon className={styles.csScopeOptionCheck} width={20} height={20} />
                      )}
                    </button>
                  )}
                  {filteredGuilds.map((g) => (
                    <button
                      key={g.server_id}
                      type="button"
                      className={`${styles.csScopeOption} ${selectedScope === g.server_id ? styles.csScopeOptionActive : ""}`}
                      role="option"
                      aria-selected={selectedScope === g.server_id}
                      onClick={() => chooseScope(g.server_id)}
                    >
                      <span className={styles.csScopeOptionLabel}>
                        <ServerChip name={g.name} iconUrl={g.icon_url} />
                        <span className={styles.csScopeOptionName}>{g.name}</span>
                      </span>
                      {selectedScope === g.server_id && (
                        <CheckIcon className={styles.csScopeOptionCheck} width={20} height={20} />
                      )}
                    </button>
                  ))}
                  {!showAllServersRow && filteredGuilds.length === 0 && (
                    <div className={styles.csScopeEmpty}>No servers found</div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Direct Messages toggle — desc varies by scope */}
          <div className={styles.csToggleRow}>
            <div className={styles.csToggleLabels}>
              <span className={styles.csToggleLabel}>Direct Messages</span>
              <span className={styles.csToggleDesc}>
                {selectedScope === "all"
                  ? "Allow DMs from other server members"
                  : "Allow DMs from other members in this server"}
              </span>
            </div>
            <ToggleSwitch
              checked={getEffective(selectedScope, "dms_from_members")}
              onChange={(v) => setEffective(selectedScope, "dms_from_members", v)}
              label="Direct Messages"
            />
          </div>

          {/* Message requests toggle */}
          <div className={styles.csToggleRow}>
            <div className={styles.csToggleLabels}>
              <span className={styles.csToggleLabel}>Message requests</span>
              <span className={styles.csToggleDesc}>
                Filter messages from server members you may not know.{" "}
                <span className={`${styles.csLink} ${styles.csLinkDisabled}`}>
                  Learn more
                </span>
              </span>
            </div>
            <ToggleSwitch
              checked={getEffective(selectedScope, "message_requests")}
              onChange={(v) => setEffective(selectedScope, "message_requests", v)}
              label="Message requests"
            />
          </div>

          {/* Per-server only: Share my activity */}
          {selectedScope !== "all" && (
            <div className={styles.csToggleRow}>
              <div className={styles.csToggleLabels}>
                <span className={styles.csToggleLabel}>Share my activity</span>
                <span className={styles.csToggleDesc}>
                  Share activity information from games and connected apps I use, including when and how I engage.
                </span>
              </div>
              <ToggleSwitch
                checked={getEffective(selectedScope, "share_my_activity")}
                onChange={(v) => setEffective(selectedScope, "share_my_activity", v)}
                label="Share my activity"
              />
            </div>
          )}

          {/* Per-server only: Activity joining */}
          {selectedScope !== "all" && (
            <div className={styles.csToggleRow}>
              <div className={styles.csToggleLabels}>
                <span className={styles.csToggleLabel}>Activity joining</span>
                <span className={styles.csToggleDesc}>
                  Allow users to join your activity in this server.{" "}
                  <span className={`${styles.csLink} ${styles.csLinkDisabled}`}>
                    Learn more
                  </span>
                </span>
              </div>
              <ToggleSwitch
                checked={getEffective(selectedScope, "activity_joining")}
                onChange={(v) => setEffective(selectedScope, "activity_joining", v)}
                label="Activity joining"
              />
            </div>
          )}

          <div className={styles.dividerLine} />

          {/* ── Friend Requests ── */}
          <h3 className={styles.csSectionTitle}>Friend Requests</h3>

          <div className={styles.csToggleRowCompact}>
            <span className={styles.csToggleLabel}>Everyone</span>
            <ToggleSwitch
              checked={prefs.friend_requests.everyone}
              onChange={(v) => setFriendReqs({ everyone: v })}
              label="Everyone"
            />
          </div>
          <div className={styles.csToggleRowCompact}>
            <span className={styles.csToggleLabel}>Friend of friends</span>
            <ToggleSwitch
              checked={prefs.friend_requests.friend_of_friends}
              onChange={(v) => setFriendReqs({ friend_of_friends: v })}
              label="Friend of friends"
            />
          </div>
          <div className={styles.csToggleRowCompact}>
            <span className={styles.csToggleLabel}>Server members</span>
            <ToggleSwitch
              checked={prefs.friend_requests.server_members}
              onChange={(v) => setFriendReqs({ server_members: v })}
              label="Server members"
            />
          </div>

          <div className={styles.spacer40} />

          <BlockedIgnoredAccounts />
        </>
      )}
    </div>
  );
}

/* ── ServerChip ──────────────────────────────────────────────────────────────
 * Tiny avatar for a guild — image when icon_url is set, first letter otherwise.
 * Mirrors ProfileContent's inline ServerIcon to avoid touching that file while
 * the account-centre branch is mid-flight; consider extracting both to
 * `components/common/` once that branch lands.
 * ────────────────────────────────────────────────────────────────────────── */
function ServerChip({ name, iconUrl, size = 24 }: { name: string; iconUrl: string | null; size?: number }) {
  const [imgError, setImgError] = useState(false);
  if (iconUrl && !imgError) {
    return (
      <Image
        src={iconUrl}
        alt={name}
        width={size}
        height={size}
        className={styles.csServerChipImg}
        onError={() => setImgError(true)}
      />
    );
  }
  // Default = 24px chip; only `18` is also used today (in the selected-server
  // pill) — both sizes have dedicated CSS variants so we never reach for an
  // inline `style={{}}` for static dimensions.
  const sizeClass = size === 18 ? styles.csServerChipFallbackSmall : "";
  return (
    <span className={`${styles.csServerChipFallback} ${sizeClass}`}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
