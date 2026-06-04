"use client";

import React from "react";
import { CloseIcon } from "@/components/icons";
import { useEscapeKey } from "@/lib/useEscapeKey";
import styles from "./SettingsModalShell.module.css";

export type SettingsShellVariant = "floating" | "fullscreen";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  ariaLabel: string;
  /** Left navigation region (each modal owns its own nav markup + styling). */
  sidebar: React.ReactNode;
  /** Right-hand content; the shell wraps it in the scroll container. */
  children: React.ReactNode;
  /**
   * `floating` — centred 940px card (User Settings).
   * `fullscreen` — edge-to-edge overlay (Server Settings).
   */
  variant?: SettingsShellVariant;
  /** Extra className appended to the inner modal element. Useful for hosts
   *  that want to animate the modal itself (e.g. ChannelSettingsModal's
   *  dirty-state shake) without owning the rest of the chrome. */
  modalClassName?: string;
}

/**
 * Shared chrome for the settings surfaces: full-viewport overlay, Escape-to-close,
 * the circular close button + "ESC" hint, and the scrollable content region.
 * The nav and the content body are supplied as slots so each surface keeps its own
 * layout and type scale.
 */
export default function SettingsModalShell({
  isOpen,
  onClose,
  ariaLabel,
  sidebar,
  children,
  variant = "floating",
  modalClassName,
}: Props) {
  useEscapeKey(onClose, isOpen);

  if (!isOpen) return null;

  const isFullscreen = variant === "fullscreen";

  const closeButton = (
    <>
      <button className={styles.closeBtn} onClick={onClose} aria-label="Close">
        <CloseIcon width={isFullscreen ? 18 : 14} height={isFullscreen ? 18 : 14} />
      </button>
      <span className={styles.closeHint}>ESC</span>
    </>
  );

  return (
    <div
      className={isFullscreen ? styles.overlayFullscreen : styles.overlayFloating}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
    >
      <div
        className={`${isFullscreen ? styles.modalFullscreen : styles.modalFloating} ${modalClassName ?? ""}`.trim()}
      >
        {sidebar}

        <div className={styles.contentRegion}>
          {isFullscreen ? (
            // Close lives in-flow as the last column after the content, so the
            // preview sits ~40px to its left (matches Discord) instead of the
            // content butting against a viewport-pinned button.
            <div className={styles.contentScrollFullscreen}>
              {children}
              <div className={styles.closeColumnFullscreen}>{closeButton}</div>
            </div>
          ) : (
            <>
              <div className={styles.closeAreaFloating}>{closeButton}</div>
              <div className={styles.contentScrollFloating}>{children}</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
