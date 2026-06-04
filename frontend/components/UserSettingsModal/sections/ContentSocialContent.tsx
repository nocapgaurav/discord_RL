"use client";

import React, { useState } from "react";
import { BlockIcon, ChevronDownIcon, EyeIcon } from "@/components/icons";
import Radio from "@/components/common/Radio";
import styles from "../UserSettingsModal.module.css";

type SensitiveFilterValue = "show" | "blur" | "block";
type SpamFilterValue = "filter-all" | "filter-non-friends" | "do-not-filter";
type ContentTab = "discord" | "connected-games";

const FILTER_OPTIONS: { value: SensitiveFilterValue; label: string; Icon: React.ComponentType<{ className?: string; width?: number; height?: number }> }[] = [
  { value: "show",  label: "Show",  Icon: EyeIcon },
  { value: "blur",  label: "Blur",  Icon: EyeIcon },
  { value: "block", label: "Block", Icon: BlockIcon },
];

interface SensitiveFilters {
  dmFriends:       SensitiveFilterValue;
  dmOthers:        SensitiveFilterValue;
  serverChannels:  SensitiveFilterValue;
}

export default function ContentSocialContent() {
  const [activeTab, setActiveTab] = useState<ContentTab>("discord");
  const [activeFilterTab, setActiveFilterTab] = useState<"mature" | "graphic">("mature");
  const [filters, setFilters] = useState<SensitiveFilters>({
    dmFriends:      "show",
    dmOthers:       "block",
    serverChannels: "show",
  });
  const [spamFilter, setSpamFilter] = useState<SpamFilterValue>("filter-non-friends");
  const [openDropdown, setOpenDropdown] = useState<keyof SensitiveFilters | null>(null);

  function setFilter(key: keyof SensitiveFilters, val: SensitiveFilterValue) {
    setFilters((prev) => ({ ...prev, [key]: val }));
    setOpenDropdown(null);
  }

  const filterRows: { key: keyof SensitiveFilters; label: string }[] = [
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
      {/* Page heading */}
      <h2 className={styles.sectionHeading}>Content &amp; Social</h2>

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

      <div className={styles.csTabDivider} />

      {activeTab === "connected-games" && (
        <div className={styles.csPlaceholder}>Connected Games settings coming soon.</div>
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
                <a className={styles.csLink} href="#" target="_blank" rel="noreferrer">
                  Learn more
                </a>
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
                {filterRows.map((row) => (
                  <div key={row.key} className={styles.csDropdownRow}>
                    <span className={styles.csDropdownLabel}>{row.label}</span>
                    <div className={styles.csDropdownWrap}>
                      <button
                        className={styles.csDropdownBtn}
                        onClick={() => setOpenDropdown(openDropdown === row.key ? null : row.key)}
                        aria-haspopup="listbox"
                        aria-expanded={openDropdown === row.key}
                      >
                        <span className={styles.csDropdownValue}>
                          {filters[row.key] === "block" ? (
                            <BlockIcon className={styles.csDropdownIcon} width={16} height={16} />
                          ) : (
                            <EyeIcon className={styles.csDropdownIcon} width={16} height={16} />
                          )}
                          <span className={styles.csDropdownText}>
                            {filters[row.key].charAt(0).toUpperCase() + filters[row.key].slice(1)}
                          </span>
                        </span>
                        <ChevronDownIcon className={styles.csDropdownChevron} width={18} height={18} />
                      </button>

                      {openDropdown === row.key && (
                        <div className={styles.csDropdownMenu} role="listbox">
                          {FILTER_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              className={`${styles.csDropdownOption} ${filters[row.key] === opt.value ? styles.csDropdownOptionActive : ""}`}
                              role="option"
                              aria-selected={filters[row.key] === opt.value}
                              onClick={() => setFilter(row.key, opt.value)}
                            >
                              <opt.Icon className={styles.csDropdownIcon} width={16} height={16} />
                              <span>{opt.label}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}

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
                <a className={styles.csLink} href="#" target="_blank" rel="noreferrer">
                  Learn more
                </a>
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
                    checked={spamFilter === value}
                    onChange={() => setSpamFilter(value)}
                    className={styles.csRadioInput}
                  />
                  <Radio checked={spamFilter === value} />
                  <span className={styles.csRadioText}>
                    <span className={styles.csRadioLabel}>{label}</span>
                    <span className={styles.csRadioDesc}>{desc}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className={styles.dividerLine} />

          {/* Friend Requests section */}
          <h3 className={styles.csSectionTitle}>Friend Requests</h3>

          <div className={styles.csBlock}>
            <div className={styles.csBlockHeader}>
              <h4 className={styles.csBlockTitle}>Who can send you a friend request</h4>
            </div>
            <div className={styles.csCheckGroup}>
              {(
                [
                  { id: "friend-req-friends", label: "Friends of Friends" },
                  { id: "friend-req-server",  label: "Server Members" },
                ] as const
              ).map(({ id, label }) => (
                <label key={id} className={styles.csCheckRow}>
                  <input type="checkbox" className={styles.csCheckbox} defaultChecked />
                  <span className={styles.csCheckLabel}>{label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className={styles.spacer40} />
        </>
      )}
    </div>
  );
}
