"use client";

import React, { useState } from "react";
import { BoostIcon } from "@/components/icons";
import type { Guild } from "./ServerSettingsModal";
import modalStyles from "./ServerSettingsModal.module.css";
import styles from "./BoostPerksSection.module.css";

interface Props {
  guild: Guild;
  serverId: number;
}

interface PerkCard {
  level: 1 | 2 | 3;
  description: React.ReactNode;
  learnMoreHref: string;
}

const LEFT_PERKS: PerkCard[] = [
  {
    level: 2,
    description: "This image will display at the top of your channels list.",
    learnMoreHref: "#",
  },
  {
    level: 1,
    description:
      "This image will display when your server invite is viewed in a browser, as well as in invite confirmation screens and Server Onboarding.",
    learnMoreHref: "#",
  },
];

/** Inline placeholder card — matches Discord's "no image set" tile (dark square
 *  with a centred image-with-plus icon). Renders next to each unlockable perk. */
function PlaceholderCard() {
  return (
    <div className={styles.placeholderCard}>
      <span className={styles.placeholderIcon} aria-hidden="true">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path
            fill="currentColor"
            fillRule="evenodd"
            clipRule="evenodd"
            d="M2 5a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v8.67c0 .12-.34.17-.39.06A2.87 2.87 0 0 0 19 12a3 3 0 0 0-2.7 1.7c-.1.18-.36.22-.48.06l-.47-.63a2 2 0 0 0-3.2 0L9.93 16.1l-.5-.64a1.5 1.5 0 0 0-2.35 0l-1.86 2.32A.75.75 0 0 0 5.81 19h5.69c.28 0 .5.23.54.5.17.95.81 1.68 1.69 2.11.11.06.06.39-.06.39H5a3 3 0 0 1-3-3V5Zm8.2.98c.23-.91-.88-1.55-1.55-.9a.93.93 0 0 1-1.3 0c-.67-.65-1.78-.01-1.55.9a.93.93 0 0 1-.65 1.12c-.9.26-.9 1.54 0 1.8.48.14.77.63.65 1.12-.23.91.88 1.55 1.55.9a.93.93 0 0 1 1.3 0c.67.65 1.78.01 1.55-.9a.93.93 0 0 1 .65-1.12c.9-.26.9-1.54 0-1.8a.93.93 0 0 1-.65-1.12Z"
          />
          <path
            fill="currentColor"
            d="M19 14a1 1 0 0 1 1 1v3h3a1 1 0 0 1 0 2h-3v3a1 1 0 0 1-2 0v-3h-3a1 1 0 1 1 0-2h3v-3a1 1 0 0 1 1-1Z"
          />
        </svg>
      </span>
    </div>
  );
}

/** Shield-shaped boost-level badge (e.g. "LVL 2") — gray pill matching the toon. */
function LevelBadge({ level }: { level: 1 | 2 | 3 }) {
  return (
    <span className={styles.levelBadge}>
      <BoostIcon width={14} height={14} className={styles.levelBadgeIcon} />
      <span className={styles.levelBadgeText}>LVL {level}</span>
    </span>
  );
}

/** Disabled "Unlock with Boosting" CTA — branded blurple outline button. */
function UnlockButton() {
  return (
    <button type="button" className={styles.unlockBtn} disabled>
      <BoostIcon width={20} height={20} />
      <span>Unlock with Boosting</span>
    </button>
  );
}

export default function BoostPerksSection(props: Props) {
  // `guild` / `serverId` will drive the unlock-CTA and progress-bar state once
  // boost data lands on the backend; reference them so future wiring is one edit.
  void props;
  const [showProgressBar, setShowProgressBar] = useState(false);

  return (
    <main className={modalStyles.main}>
      <div className={`${modalStyles.mainColumn} ${styles.boostColumn}`}>
        <h2 className={modalStyles.sectionHeading}>Boost Perks</h2>

        {/* ── Show Boost progress bar toggle ─────────────────────────── */}
        <div className={styles.toggleRow}>
          <div className={styles.toggleLabelGroup}>
            <label className={styles.toggleLabel} htmlFor="boost-progress-toggle">
              Show Boost progress bar
            </label>
            <p className={styles.toggleHelper}>
              Servers with the Boost progress bar enabled get more Boosts. This progress bar will
              display in your channel list, attached to your server name (or server banner if you
              have one set).
            </p>
          </div>
          <button
            id="boost-progress-toggle"
            type="button"
            role="switch"
            aria-checked={showProgressBar}
            aria-label="Show Boost progress bar"
            className={`${modalStyles.toggle} ${showProgressBar ? modalStyles.toggleOn : ""}`}
            onClick={() => setShowProgressBar((v) => !v)}
          >
            <span className={modalStyles.toggleKnob} />
          </button>
        </div>

        <div className={modalStyles.divider} />

        {/* ── Two-column perk rows (LVL 2 + placeholder, LVL 1 + placeholder) ── */}
        {LEFT_PERKS.map((perk, idx) => (
          <React.Fragment key={perk.level}>
            <div className={styles.perkRow}>
              <div className={styles.perkInfo}>
                <div className={styles.perkHeading}>
                  <LevelBadge level={perk.level} />
                </div>
                <p className={styles.perkDescription}>{perk.description}</p>
                <p className={styles.perkLearnMore}>
                  <a
                    className={styles.learnMoreLink}
                    href={perk.learnMoreHref}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Learn more
                  </a>
                </p>
                <div className={styles.perkAction}>
                  <UnlockButton />
                </div>
              </div>
              <PlaceholderCard />
            </div>
            {idx < LEFT_PERKS.length - 1 && <div className={modalStyles.divider} />}
          </React.Fragment>
        ))}

        <div className={modalStyles.divider} />

        {/* ── LVL 3 full-width row (Vanity URL) ──────────────────────── */}
        <div className={styles.fullPerk}>
          <div className={styles.perkHeading}>
            <LevelBadge level={3} />
          </div>
          <p className={styles.perkLearnMore}>
            <a
              className={styles.learnMoreLink}
              href="#"
              target="_blank"
              rel="noopener noreferrer"
            >
              Learn more.
            </a>
          </p>
          <div className={styles.perkAction}>
            <UnlockButton />
          </div>
        </div>
      </div>
    </main>
  );
}
