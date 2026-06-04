"use client";

import React, { useCallback, useRef, useState } from "react";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { USER_ENDPOINTS } from "@/api/endpoints";
import { MicIcon, MicMutedIcon, HeadphonesIcon, HeadphonesDeafenedIcon, SettingsIcon, ChevronDownIcon } from "@/components/icons";
import Avatar from "@/components/common/Avatar";
import UserMiniProfile from "@/components/UserMiniProfile";
import SetStatusModal from "@/components/SetStatusModal";
import { setSelfDeaf, setSelfMute, useVoiceState } from "@/lib/voiceState";
import styles from "./UserPanel.module.css";

interface User {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  banner_color: string | null;
  status: string;
  /** Free-text bio set in the user profile. Used as a fallback secondary
   *  line under the username when we don't have a custom_status yet — matches
   *  Discord's TOON .s12 (small muted text below the name). */
  bio?: string | null;
}

function statusDotColor(s: string): string {
  if (s === "online") return "var(--status-online)";
  if (s === "idle") return "var(--status-idle)";
  if (s === "dnd") return "var(--status-dnd)";
  return "var(--status-offline)";
}

interface Props {
  onSettingsClick?: () => void;
  /** Same as `onSettingsClick`, but the parent should open the settings
   *  modal scrolled to the Profiles tab (per the mini-profile "Edit Profile"
   *  flow). Falls back to `onSettingsClick` if not provided. */
  onEditProfileClick?: () => void;
  /** Extra class for the outer panel — used by AppView to overlay the panel
   *  across rail + sidebar (absolute positioning). */
  className?: string;
}

/**
 * Bottom-of-sidebar user panel (avatar + name + status + mic/deafen/settings).
 * Rendered at the AppView level as an overlay spanning the server rail and
 * the channel/DM sidebar (matches Discord's TOON .s94).
 */
export default function UserPanel({ onSettingsClick, onEditProfileClick, className }: Props) {
  const { data: me } = useSWR<User>(USER_ENDPOINTS.me, fetcher);
  // Custom status — when set, replaces the presence label as the secondary
  // line in the user panel (Discord-style). Cleared via `text=null` in the
  // SetStatusModal; we mutate the same SWR key there, so this reflects
  // saves and clears without a manual reload.
  const { data: customStatus } = useSWR<{ text: string | null; emoji: string | null }>(
    USER_ENDPOINTS.customStatus,
    fetcher,
  );
  // Voice prefs are persisted server-side in `voice_states.self_mute` /
  // `voice_states.self_deaf` via `PATCH /api/users/@me/voice-state` —
  // the toggle state survives reload.
  const { selfMute: muted, selfDeaf: deafened } = useVoiceState();

  const displayName = me?.display_name ?? me?.username ?? "User";
  // Discord shows the user's custom status here; we don't store one yet, so
  // we fall back to bio, then to the resolved presence label.
  const statusLabel =
    me?.status === "online" ? "Online"
    : me?.status === "idle" ? "Idle"
    : me?.status === "dnd" ? "Do Not Disturb"
    : "Offline";
  // Priority: custom status > bio > presence label. Custom status wins
  // because the user explicitly set it.
  const customStatusText = customStatus?.text?.trim() || "";
  const secondaryLine = customStatusText || me?.bio?.trim() || statusLabel;
  const handleLine = me?.username ?? "";

  // Mini-profile popover — anchored to the userInfo block. We capture the
  // anchor's bounding rect at click time so the popover can position itself
  // above the panel (the panel is at fixed `bottom`/`left`, so the rect is
  // stable for the lifetime of the popover).
  const userInfoRef = useRef<HTMLDivElement>(null);
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
  const [statusOpen, setStatusOpen] = useState(false);
  const openMiniProfile = useCallback(() => {
    const el = userInfoRef.current;
    if (!el) return;
    setAnchorRect(el.getBoundingClientRect());
  }, []);
  const closeMiniProfile = useCallback(() => setAnchorRect(null), []);
  const openSetStatus = useCallback(() => setStatusOpen(true), []);
  const closeSetStatus = useCallback(() => setStatusOpen(false), []);

  return (
    <div className={`${styles.userPanel}${className ? ` ${className}` : ""}`}>
      {/* Combined click target — per the TOON .s1 capture: avatar + name +
          secondary line live in a single 241-px-wide button-styled div with
          gap:8, padding:5 4, border-radius:4, that highlights on hover and
          opens the mini-profile on click. The right-side mic / headphones /
          settings controls sit OUTSIDE this trigger and are unaffected. */}
      <div
        ref={userInfoRef}
        className={styles.userTrigger}
        role="button"
        tabIndex={0}
        aria-label="Open profile"
        aria-haspopup="dialog"
        aria-expanded={anchorRect !== null}
        onClick={openMiniProfile}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openMiniProfile();
          }
        }}
      >
        <div className={styles.avatarWrap}>
          <Avatar src={me?.avatar_url} alt={displayName} size={32} seed={me?.user_id ?? 0} />
          <div
            className={styles.statusDot}
            data-status={me?.status ?? "offline"}
            style={{ backgroundColor: statusDotColor(me?.status ?? "offline") }}
          />
        </div>
        <div className={styles.userInfo}>
          <div className={styles.userName}>{displayName}</div>
          {/* Secondary line — swaps from presence label to @handle on hover.
              Both lines occupy the same row; the default slides UP-and-OUT
              while the handle slides UP-IN from below. CSS-only animation,
              driven by `:hover` on the parent `.userTrigger`. */}
          <div className={styles.userSecondary}>
            <span className={`${styles.userStatus} ${styles.userSecondaryLine}`}>
              {secondaryLine}
            </span>
            <span className={`${styles.userHandle} ${styles.userSecondaryLine}`}>
              {handleLine}
            </span>
          </div>
        </div>
      </div>
      <div className={styles.controls}>
        {/* Mute control — composite button (icon + chevron-down splits the
            mute toggle from the input-options dropdown). TOON .s15 / .s18.
            Clicking the icon half toggles muted; the chevron is a stub for
            the future input-device picker. */}
        <div className={styles.ctrlGroup}>
          <button
            className={`${styles.ctrlBtn} ${styles.ctrlBtnLeft} ${muted ? styles.ctrlBtnMuted : ""}`}
            aria-label={muted ? "Unmute" : "Mute"}
            aria-pressed={muted}
            onClick={() => void setSelfMute(!muted)}
          >
            {muted ? (
              <MicMutedIcon width={20} height={20} />
            ) : (
              <MicIcon width={20} height={20} />
            )}
          </button>
          <button
            className={`${styles.ctrlChevron} ${muted ? styles.ctrlChevronMuted : ""}`}
            aria-label="Input Options"
          >
            <ChevronDownIcon width={12} height={12} />
          </button>
        </div>
        {/* Deafen control — same composite. Red tint when deafened. */}
        <div className={styles.ctrlGroup}>
          <button
            className={`${styles.ctrlBtn} ${styles.ctrlBtnLeft} ${deafened ? styles.ctrlBtnMuted : ""}`}
            aria-label={deafened ? "Undeafen" : "Deafen"}
            aria-pressed={deafened}
            onClick={() => void setSelfDeaf(!deafened)}
          >
            {deafened ? (
              <HeadphonesDeafenedIcon width={20} height={20} />
            ) : (
              <HeadphonesIcon width={20} height={20} />
            )}
          </button>
          <button
            className={`${styles.ctrlChevron} ${deafened ? styles.ctrlChevronMuted : ""}`}
            aria-label="Output Options"
          >
            <ChevronDownIcon width={12} height={12} />
          </button>
        </div>
        <button className={styles.ctrlBtn} aria-label="User Settings" onClick={onSettingsClick}>
          <SettingsIcon width={20} height={20} />
        </button>
      </div>
      {anchorRect && (
        <UserMiniProfile
          anchorRect={anchorRect}
          onClose={closeMiniProfile}
          onEditProfile={() => (onEditProfileClick ?? onSettingsClick)?.()}
          onAddStatus={openSetStatus}
        />
      )}
      {me && (
        <SetStatusModal
          isOpen={statusOpen}
          onClose={closeSetStatus}
          user={me}
        />
      )}
    </div>
  );
}
