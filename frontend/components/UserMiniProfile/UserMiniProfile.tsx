"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import useSWR, { mutate } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { USER_ENDPOINTS } from "@/api/endpoints";
import Avatar from "@/components/common/Avatar";
import Tooltip from "@/components/common/Tooltip";
import {
  ChevronRightIcon,
  PencilIcon,
  AccountIcon,
  PlusIcon,
  CheckIcon,
  CopyIcon,
  TrashIcon,
} from "@/components/icons";
import styles from "./UserMiniProfile.module.css";

interface User {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  banner_url?: string | null;
  banner_color?: string | null;
  status: string;
}

type Presence = "online" | "idle" | "dnd" | "invisible";
type SubmenuKind = "presence" | "accounts";

interface Props {
  /** Bounding rect of the anchor (the user-panel name/handle block). The
   *  popover positions itself directly above the anchor. */
  anchorRect: DOMRect;
  onClose: () => void;
  /** Invoked when the user clicks "Edit Profile" — UserPanel routes this to
   *  open the existing UserSettingsModal. */
  onEditProfile: () => void;
  /** Invoked when the user clicks the "Add Status" pill — UserPanel routes
   *  this to open the existing SetStatusModal and closes the popover. */
  onAddStatus: () => void;
}

function statusDotColor(s: string): string {
  if (s === "online") return "var(--status-online)";
  if (s === "idle") return "var(--status-idle)";
  if (s === "dnd") return "var(--status-dnd)";
  return "var(--status-offline)";
}

function statusLabel(s: string): string {
  if (s === "online") return "Online";
  if (s === "idle") return "Idle";
  if (s === "dnd") return "Do Not Disturb";
  if (s === "invisible") return "Invisible";
  return "Offline";
}

const STATUS_OPTIONS: { value: Presence; label: string; subLabel?: string }[] = [
  { value: "online", label: "Online" },
  { value: "idle", label: "Idle" },
  {
    value: "dnd",
    label: "Do Not Disturb",
    subLabel: "You will not receive desktop notifications",
  },
  { value: "invisible", label: "Invisible", subLabel: "You will appear offline" },
];

/** Discord's "Set <status> for X" durations. The minute count drives the
 *  optional `status_expires_at` future-work — for now we only apply the
 *  presence (the duration just labels the user's intent). `Forever` carries
 *  `minutes: null` so we know to never auto-revert. */
const DURATION_OPTIONS: { key: string; label: string; minutes: number | null }[] = [
  { key: "15m", label: "For 15 Minutes", minutes: 15 },
  { key: "1h", label: "For 1 Hour", minutes: 60 },
  { key: "8h", label: "For 8 Hours", minutes: 8 * 60 },
  { key: "24h", label: "For 24 Hours", minutes: 24 * 60 },
  { key: "3d", label: "For 3 Days", minutes: 3 * 24 * 60 },
  { key: "forever", label: "Forever", minutes: null },
];

const CARD_WIDTH = 300;
const SUBMENU_WIDTH = 300;
const DURATION_WIDTH = 220;
const MARGIN = 8;

/**
 * Mini-profile popover surfaced when the user clicks the name / handle block
 * in the bottom user panel. Layout mirrors Discord's TOON capture (.toon):
 *   - 300-px card with banner + 80-px avatar + Add-Status pill + identity
 *     block + two panels (Edit Profile + presence picker; Switch Accounts).
 *   - Presence picker and Switch Accounts open as SEPARATE floating panels
 *     anchored to the right of the main card (per .toon `.s31` — 300×210
 *     with its own border + shadow), NOT inline children of the main card.
 *     A click outside both panels closes the whole thing.
 */
export default function UserMiniProfile({
  anchorRect,
  onClose,
  onEditProfile,
  onAddStatus,
}: Props) {
  const { data: me } = useSWR<User>(USER_ENDPOINTS.me, fetcher);
  const { data: customStatus } = useSWR<{ text: string | null; emoji: string | null }>(
    USER_ENDPOINTS.customStatus,
    fetcher,
  );
  const cardRef = useRef<HTMLDivElement>(null);
  const submenuRef = useRef<HTMLDivElement>(null);
  const presenceRowRef = useRef<HTMLButtonElement>(null);
  const accountsRowRef = useRef<HTMLButtonElement>(null);

  const [submenu, setSubmenu] = useState<SubmenuKind | null>(null);
  const [submenuAnchorRect, setSubmenuAnchorRect] = useState<DOMRect | null>(null);
  // Third-level "Set <status> for X" duration picker. Anchored to the row
  // inside the presence submenu, opens to its right (or flips to the left if
  // it would overflow). `null` = no duration sub-popover open.
  const [durationFor, setDurationFor] = useState<Presence | null>(null);
  const [durationAnchorRect, setDurationAnchorRect] = useState<DOMRect | null>(null);
  const durationRef = useRef<HTMLDivElement>(null);
  // "Copied!" feedback for the handle-copy button — turns the tooltip green
  // for ~1.4 s after a successful clipboard write, then reverts.
  const [copied, setCopied] = useState(false);

  // Outside-click + Escape. "Outside" = outside BOTH the main card AND any
  // open submenu — otherwise clicking on the submenu would close the card
  // and remove its own positioning context before the click handler fires.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inCard = cardRef.current?.contains(target);
      const inSubmenu = submenuRef.current?.contains(target);
      const inDuration = durationRef.current?.contains(target);
      if (inCard || inSubmenu || inDuration) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (durationFor) {
        setDurationFor(null);
        setDurationAnchorRect(null);
        return;
      }
      if (submenu) {
        setSubmenu(null);
        setSubmenuAnchorRect(null);
        return;
      }
      onClose();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, submenu, durationFor]);

  // Main card: pinned above the anchor (user panel) at left:anchor.left,
  // clamped to the viewport.
  const cardStyle = useMemo<React.CSSProperties>(() => {
    const left = Math.max(
      MARGIN,
      Math.min(anchorRect.left, window.innerWidth - CARD_WIDTH - MARGIN),
    );
    return {
      position: "fixed",
      left,
      bottom: window.innerHeight - anchorRect.top + MARGIN,
      width: CARD_WIDTH,
      zIndex: 200,
    };
  }, [anchorRect]);

  // Submenu: a separate floating panel. Positioned to the RIGHT of the main
  // card (preferred — matches Discord's reference), aligned vertically with
  // the row that was clicked. If there is no room on the right, flip to the
  // LEFT of the main card. The bottom edge is clamped to the viewport.
  const submenuStyle = useMemo<React.CSSProperties | null>(() => {
    if (!submenuAnchorRect) return null;
    const cardLeft = cardStyle.left as number;
    const cardRight = cardLeft + CARD_WIDTH;
    // Per-kind height so the viewport clamp matches each panel's real size.
    // Presence picker has 4 rows + duration affordances (~220px); the
    // accounts panel is only 2 short rows (~90px). Using one fixed guess
    // over-clamped the short accounts panel far above its trigger row.
    const submenuHeightGuess = submenu === "accounts" ? 90 : 220;
    const fitsRight = cardRight + MARGIN + SUBMENU_WIDTH <= window.innerWidth - MARGIN;
    const left = fitsRight
      ? cardRight + MARGIN
      : Math.max(MARGIN, cardLeft - SUBMENU_WIDTH - MARGIN);
    // Align the submenu's top with the trigger row's top, but never let the
    // bottom go past the viewport.
    const top = Math.min(
      submenuAnchorRect.top,
      window.innerHeight - submenuHeightGuess - MARGIN,
    );
    return {
      position: "fixed",
      left,
      top,
      width: SUBMENU_WIDTH,
      zIndex: 201,
    };
  }, [submenuAnchorRect, cardStyle.left, submenu]);

  // Hover-triggered open / re-anchor / close for the first-level submenus
  // (presence + accounts). Hovering Idle opens the presence submenu;
  // hovering Switch Accounts opens the accounts submenu; hovering Edit
  // Profile (or any other row) closes whichever is open. The duration
  // popover is always closed when this fires — it's anchored to a presence
  // row, so leaving the presence row should remove the third level too.
  const openSubmenu = useCallback(
    (kind: SubmenuKind | null, el: HTMLElement | null) => {
      setDurationFor(null);
      setDurationAnchorRect(null);
      if (kind === null) {
        setSubmenu(null);
        setSubmenuAnchorRect(null);
        return;
      }
      if (!el) return;
      setSubmenuAnchorRect(el.getBoundingClientRect());
      setSubmenu(kind);
    },
    [],
  );

  // Hover-triggered open/re-anchor of the duration popover. Used by
  // `onMouseEnter` on each status row in the presence submenu — hovering
  // Idle / DND / Invisible reveals the duration popover anchored to that
  // row; hovering Online closes the popover (no duration variants).
  const openDurationFor = useCallback(
    (status: Presence | null, el: HTMLElement | null) => {
      if (status === null) {
        setDurationFor(null);
        setDurationAnchorRect(null);
        return;
      }
      if (!el) return;
      setDurationAnchorRect(el.getBoundingClientRect());
      setDurationFor(status);
    },
    [],
  );

  // Position the duration popover to the RIGHT of the trigger row inside
  // the status submenu, aligned to the row's top. Flips to the left if it
  // would overflow the viewport. The `top` follows the hovered row but is
  // bounded by the viewport bottom so the panel never escapes the screen —
  // as you hover Idle → DND → Invisible the popover slides down with the
  // row until further movement would clip below the viewport, at which
  // point it clamps in place. 220 px is the actual rendered height (6 rows
  // ≈ 32 px each + 8 px padding) — overestimating made the clamp fire
  // before the popover had even slid past the first row.
  const durationStyle = useMemo<React.CSSProperties | null>(() => {
    if (!durationAnchorRect) return null;
    const fitsRight =
      durationAnchorRect.right + MARGIN + DURATION_WIDTH <= window.innerWidth - MARGIN;
    const left = fitsRight
      ? durationAnchorRect.right + MARGIN
      : Math.max(MARGIN, durationAnchorRect.left - DURATION_WIDTH - MARGIN);
    const HEIGHT_GUESS = 220;
    const top = Math.max(
      MARGIN,
      Math.min(
        durationAnchorRect.top,
        window.innerHeight - HEIGHT_GUESS - MARGIN,
      ),
    );
    return {
      position: "fixed",
      left,
      top,
      width: DURATION_WIDTH,
      zIndex: 202,
    };
  }, [durationAnchorRect]);

  // The "Set <status> for X" picker passes a duration alongside the presence
  // change. The backend currently has no `status_expires_at` column — once
  // it lands, thread `durationMinutes` into the PATCH body and a server-side
  // job will revert. For now the duration is intentionally not persisted
  // (the picker still applies the presence).
  const setPresence = useCallback(
    async (next: Presence) => {
      if (!me) return;
      await mutationFetcher(USER_ENDPOINTS.byId(me.user_id), {
        method: "PATCH",
        body: { status: next },
      });
      await mutate(USER_ENDPOINTS.me);
      setSubmenu(null);
      setSubmenuAnchorRect(null);
      setDurationFor(null);
      setDurationAnchorRect(null);
    },
    [me],
  );

  // Clear custom status — PUT with text=null, then revalidate both the
  // custom-status key (used by the bubble here and the UserPanel secondary
  // line) and `/me` for any cached display name / status couplings.
  const clearCustomStatus = useCallback(async () => {
    await mutationFetcher(USER_ENDPOINTS.customStatus, {
      method: "PUT",
      body: { text: null, emoji: null, expires_at: null },
    });
    await Promise.all([
      mutate(USER_ENDPOINTS.customStatus),
      mutate(USER_ENDPOINTS.me),
    ]);
  }, []);

  const handleCopyUsername = useCallback(async () => {
    if (!me) return;
    try {
      await navigator.clipboard.writeText(me.username);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard API can reject in non-secure contexts; silently ignore —
      // the tooltip just won't flip and the user can copy by hand.
    }
  }, [me]);

  if (!me) return null;

  const displayName = me.display_name ?? me.username;
  // Only dynamic values stay inline; the static fallback color lives in the
  // `.banner` CSS class (applied unconditionally below).
  const bannerStyle: React.CSSProperties = me.banner_url
    ? { backgroundImage: `url(${me.banner_url})`, backgroundSize: "cover", backgroundPosition: "center" }
    : me.banner_color
      ? { backgroundColor: me.banner_color }
      : {};

  return createPortal(
    <>
      <div ref={cardRef} className={styles.card} style={cardStyle} role="dialog" aria-label="Profile">
        <div className={styles.banner} style={bannerStyle} />

        <div className={styles.avatarWrap}>
          <Avatar src={me.avatar_url} alt={displayName} size={76} seed={me.user_id} />
          <Tooltip label={statusLabel(me.status)}>
            <span
              className={styles.statusDot}
              data-status={me.status}
              style={{ backgroundColor: statusDotColor(me.status) }}
              role="img"
              aria-label={statusLabel(me.status)}
            />
          </Tooltip>
        </div>

        {customStatus?.text ? (
          // Status bubble — replaces the "Add Status" pill when the user has
          // an active custom status. Hovering reveals an Edit / Clear pill
          // (per the Discord reference); the bubble text shrinks to nothing
          // (opacity 0) underneath so the controls take its place visually.
          <div className={styles.statusBubble} aria-label="Custom status">
            <span className={styles.statusBubbleText}>
              {customStatus.emoji && (
                <span className={styles.statusBubbleEmoji}>{customStatus.emoji}</span>
              )}
              {customStatus.text}
            </span>
            <div className={styles.statusBubbleActions}>
              <Tooltip label="Edit">
                <button
                  type="button"
                  className={styles.statusBubbleAction}
                  aria-label="Edit status"
                  onClick={() => {
                    onAddStatus();
                    onClose();
                  }}
                >
                  <PencilIcon width={14} height={14} />
                </button>
              </Tooltip>
              <Tooltip label="Clear">
                <button
                  type="button"
                  className={styles.statusBubbleAction}
                  aria-label="Clear status"
                  onClick={() => void clearCustomStatus()}
                >
                  <TrashIcon width={14} height={14} />
                </button>
              </Tooltip>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className={styles.addStatus}
            onClick={() => {
              onAddStatus();
              onClose();
            }}
          >
            <PlusIcon width={14} height={14} />
            <span>Add Status</span>
          </button>
        )}

        <div className={styles.identity}>
          <div className={styles.nameRow}>
            <span className={styles.name}>{displayName}</span>
            <Tooltip
              label={copied ? "Copied !" : "Copy Username"}
              position="top"
              variant={copied ? "success" : "default"}
            >
              <button
                type="button"
                className={`${styles.copyBtn} ${copied ? styles.copyBtnCopied : ""}`}
                aria-label="Copy Username"
                onClick={() => void handleCopyUsername()}
              >
                <CopyIcon width={16} height={16} />
              </button>
            </Tooltip>
          </div>
          <div className={styles.handleRow}>
            <span className={styles.handle}>{me.username}</span>
            <span className={styles.handleBadge} aria-hidden="true">#</span>
          </div>
        </div>

        <div className={styles.panel}>
          <button
            type="button"
            className={styles.row}
            onMouseEnter={() => openSubmenu(null, null)}
            onClick={() => {
              onEditProfile();
              onClose();
            }}
          >
            <PencilIcon width={16} height={16} className={styles.rowIcon} />
            <span className={styles.rowLabel}>Edit Profile</span>
          </button>
          <div className={styles.rowDivider} />
          <button
            ref={presenceRowRef}
            type="button"
            className={`${styles.row} ${submenu === "presence" ? styles.rowActive : ""}`}
            aria-haspopup="menu"
            aria-expanded={submenu === "presence"}
            onMouseEnter={(e) => openSubmenu("presence", e.currentTarget)}
          >
            <span
              className={styles.statusDotInline}
              data-status={me.status}
              style={{ backgroundColor: statusDotColor(me.status) }}
            />
            <span className={styles.rowLabel}>{statusLabel(me.status)}</span>
            <ChevronRightIcon width={16} height={16} className={styles.rowChevron} />
          </button>
        </div>

        <div className={styles.panel}>
          <button
            ref={accountsRowRef}
            type="button"
            className={`${styles.row} ${submenu === "accounts" ? styles.rowActive : ""}`}
            aria-haspopup="menu"
            aria-expanded={submenu === "accounts"}
            onMouseEnter={(e) => openSubmenu("accounts", e.currentTarget)}
          >
            <AccountIcon width={16} height={16} className={styles.rowIcon} />
            <span className={styles.rowLabel}>Switch Accounts</span>
            <ChevronRightIcon width={16} height={16} className={styles.rowChevron} />
          </button>
        </div>
      </div>

      {submenu && submenuStyle && (
        <div
          ref={submenuRef}
          className={styles.submenuCard}
          style={submenuStyle}
          role="menu"
          aria-label={submenu === "presence" ? "Status Actions" : "Account Actions"}
        >
          {submenu === "presence" && (
            <div className={styles.submenuBody}>
              {STATUS_OPTIONS.map((opt, idx) => (
                <React.Fragment key={opt.value}>
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup={opt.value !== "online" ? "menu" : undefined}
                    aria-expanded={
                      opt.value !== "online" ? durationFor === opt.value : undefined
                    }
                    className={`${styles.submenuRow} ${
                      durationFor === opt.value ? styles.submenuRowActive : ""
                    }`}
                    onMouseEnter={(e) => {
                      // Online closes the duration popover (no variants);
                      // every other row opens / re-anchors it to that row.
                      openDurationFor(
                        opt.value === "online" ? null : opt.value,
                        e.currentTarget,
                      );
                    }}
                    onClick={() => void setPresence(opt.value)}
                  >
                    <span
                      className={styles.submenuDot}
                      data-status={opt.value}
                      style={{ backgroundColor: statusDotColor(opt.value) }}
                    />
                    <div className={styles.submenuLabels}>
                      <div className={styles.submenuLabel}>{opt.label}</div>
                      {opt.subLabel && (
                        <div className={styles.submenuSubLabel}>{opt.subLabel}</div>
                      )}
                    </div>
                    {opt.value !== "online" && (
                      <ChevronRightIcon
                        width={16}
                        height={16}
                        className={styles.submenuChevron}
                      />
                    )}
                  </button>
                  {idx === 0 && <div className={styles.submenuDivider} />}
                </React.Fragment>
              ))}
            </div>
          )}

          {submenu === "accounts" && (
            <div className={styles.submenuBody}>
              <div className={styles.submenuRow}>
                <Avatar src={me.avatar_url} alt={displayName} size={20} seed={me.user_id} />
                <div className={styles.submenuLabels}>
                  <div className={styles.submenuLabel}>{me.username}</div>
                </div>
                <CheckIcon
                  width={16}
                  height={16}
                  className={styles.submenuCheck}
                />
              </div>
              <div className={styles.submenuDivider} />
              <button
                type="button"
                role="menuitem"
                className={`${styles.submenuRow} ${styles.submenuRowDisabled}`}
                disabled
                aria-disabled="true"
                title="Multi-account switching isn't supported in this build"
              >
                <span className={styles.submenuLabel}>Manage Accounts</span>
              </button>
            </div>
          )}
        </div>
      )}

      {durationFor && durationStyle && (
        <div
          ref={durationRef}
          className={styles.submenuCard}
          style={durationStyle}
          role="menu"
          aria-label={`Set ${statusLabel(durationFor)} for…`}
        >
          <div className={styles.submenuBody}>
            {DURATION_OPTIONS.map((d) => (
              <button
                key={d.key}
                type="button"
                role="menuitem"
                className={styles.submenuRow}
                onClick={() => {
                  void setPresence(durationFor);
                  void d.minutes; // intent recorded for future status_expires_at
                }}
              >
                <span className={styles.submenuLabel}>{d.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </>,
    document.body,
  );
}
