"use client";

import React from "react";
import { NitroIcon, PlusCircleIcon, PencilIcon } from "@/components/icons";
import styles from "./NitroUpsellSection.module.css";
import pcStyles from "./ProfileContent.module.css";

interface NitroUpsellProps {
  variant?: "main" | "per-server";
}

export default function NitroUpsellSection({ variant = "main" }: NitroUpsellProps) {
  if (variant === "per-server") {
    return (
      <div className={styles.nitroSection}>
        <div className={styles.nitroHeader}>
          <div>
            <div className={styles.nitroTitle}>Make unique profiles for each server</div>
            <div className={styles.nitroDesc}>
              Customize your profile for every server, from avatar decorations to bios.
              Only with Nitro.
            </div>
          </div>
        </div>
        <button className={`${pcStyles.btnDisabled} ${styles.nitroUnlockBtn}`} disabled>
          Unlock with Nitro
        </button>
      </div>
    );
  }

  return (
    <div className={styles.nitroSection}>
      <div className={styles.nitroTwoCol}>

        {/* ── Left: title + settings ── */}
        <div className={styles.nitroLeft}>
          <div className={styles.nitroTitleBlock}>
            <div className={styles.nitroTitle}>Try out Nitro!</div>
            <div className={styles.nitroDesc}>
              See what your profile could look like with Nitro.
            </div>
          </div>

          <div className={styles.nitroFieldGroup}>
            <div className={styles.nitroFieldLabel}>Profile Theme</div>
            <div className={styles.nitroThemeRow}>
              <div className={styles.nitroColorGroup}>
                <div className={styles.nitroSwatchWrap}>
                  <div className={`${styles.nitroSwatch} ${styles.nitroSwatchPrimary}`} />
                  <span className={styles.nitroSwatchPen}>
                    <PencilIcon width={11} height={11} />
                  </span>
                </div>
                <div className={styles.nitroColorLabel}>Primary</div>
              </div>
              <div className={styles.nitroColorGroup}>
                <div className={styles.nitroSwatchWrap}>
                  <div className={`${styles.nitroSwatch} ${styles.nitroSwatchAccent}`} />
                  <span className={styles.nitroSwatchPen}>
                    <PencilIcon width={11} height={11} />
                  </span>
                </div>
                <div className={styles.nitroColorLabel}>Accent</div>
              </div>
            </div>
          </div>

          <div className={styles.nitroFieldGroup}>
            <div className={styles.nitroFieldLabel}>Profile Banner</div>
            <div className={styles.nitroBtnRow}>
              <button className={styles.nitroFillBtn} disabled>Change Banner</button>
              <button className={styles.nitroOutlineBtn} disabled>Remove Banner</button>
            </div>
          </div>

          <div className={styles.nitroFieldGroup}>
            <div className={styles.nitroFieldLabel}>Animated avatar</div>
            <div className={styles.nitroBtnRow}>
              <button className={styles.nitroFillBtn} disabled>Add Animated Avatar</button>
            </div>
          </div>

          <div className={styles.nitroFieldGroup}>
            <div className={styles.nitroFieldLabel}>Display Name Styles</div>
            <div className={styles.nitroBtnRow}>
              <button className={styles.nitroFillBtn} disabled>Change Style</button>
            </div>
          </div>

          <div className={styles.nitroBadgeNote}>
            Nitro also includes an exclusive Nitro badge.
          </div>
        </div>

        {/* ── Right: Nitro Preview + card ── */}
        <div className={styles.nitroRight}>
          <div className={styles.nitroPreviewLabel}>
            <NitroIcon width={14} height={14} />
            <span>Nitro Preview</span>
          </div>

          <button className={styles.neonSpaceBtn} disabled>
            <span className={styles.neonSparkle}>✦</span>
            <span className={styles.neonSpaceText}>NEON SPACE</span>
            <span className={styles.neonSparkle}>✦</span>
          </button>

          {/* Mini profile card showing Neon Space theme */}
          <div className={styles.nitroPreviewCard}>
            <div className={styles.nitroCardBanner} />
            <div className={styles.nitroCardAvatarRow}>
              <div className={styles.nitroCardAvatarWrap}>
                <div className={styles.nitroCardAvatar}>
                  {/* Discord mascot silhouette via SVG path */}
                  <svg viewBox="0 0 80 80" width={80} height={80} aria-hidden>
                    <defs>
                      <radialGradient id="avatarGrad" cx="40%" cy="40%">
                        <stop offset="0%" stopColor="#ff6db3" />
                        <stop offset="100%" stopColor="#c43b8a" />
                      </radialGradient>
                    </defs>
                    <circle cx="40" cy="40" r="40" fill="url(#avatarGrad)" />
                    {/* Simplified Discord wumpus silhouette */}
                    <ellipse cx="40" cy="38" rx="22" ry="20" fill="white" />
                    <circle cx="31" cy="34" r="5" fill="#ff6db3" />
                    <circle cx="49" cy="34" r="5" fill="#ff6db3" />
                    <circle cx="31" cy="33" r="3" fill="#1e1f22" />
                    <circle cx="49" cy="33" r="3" fill="#1e1f22" />
                    <ellipse cx="40" cy="50" rx="10" ry="5" fill="#ff6db3" />
                  </svg>
                </div>
                <span className={styles.nitroCardStatus} />
              </div>
              <button className={styles.nitroCardAddStatus} disabled>
                <PlusCircleIcon width={12} height={12} />
                <span>Add Status</span>
              </button>
            </div>
            <div className={styles.nitroCardInfo}>
              <div className={styles.nitroCardName}>INTELPLAYZ</div>
              <div className={styles.nitroCardUsernameRow}>
                <span className={styles.nitroCardUsername}>_intelplayz</span>
                <span className={styles.nitroCardBadge}>#</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className={styles.nitroFooter}>
        <div className={styles.nitroFooterText}>
          Level up your look, only with{" "}
          <span className={styles.nitroLink}>Nitro</span>
        </div>
        <button className={styles.nitroGetBtn} disabled>
          <NitroIcon width={16} height={16} />
          <span>Get Nitro</span>
        </button>
      </div>
    </div>
  );
}
