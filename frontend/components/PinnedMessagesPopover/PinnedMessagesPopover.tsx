"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { MESSAGE_ENDPOINTS } from "@/api/endpoints";
import { Message, isJumboEmoji } from "@/lib/discord";
import { formatMessageTimestamp } from "@/lib/time";
import Avatar from "@/components/common/Avatar";
import MessageContent from "@/components/MessageContent";
import { PinIcon } from "@/components/icons";
import { jumpToMessage } from "@/lib/jumpToMessage";
import styles from "./PinnedMessagesPopover.module.css";

interface Props {
  channelId: number;
  onClose: () => void;
  /** Element to anchor the popover under (typically the pin-button in the
   *  channel header). When provided, the popover positions its top-right
   *  corner just below the anchor's bottom-right and renders a tooltip-style
   *  arrow at its top-right pointing back at the anchor. */
  anchorEl?: HTMLElement | null;
}

const ARROW_OFFSET_FROM_RIGHT = 14;
const GAP_BELOW_ANCHOR = 10;

export default function PinnedMessagesPopover({
  channelId,
  onClose,
  anchorEl,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const { data, isLoading } = useSWR<Message[]>(
    MESSAGE_ENDPOINTS.pins(channelId),
    fetcher,
  );
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);

  // Position the popover under the anchor (channel-header pin button) — top
  // sits `GAP_BELOW_ANCHOR` below the anchor; right aligns with the anchor's
  // right edge so the arrow at the popover's top-right points at the button.
  useLayoutEffect(() => {
    if (!anchorEl) {
      setPos(null);
      return;
    }
    const recompute = () => {
      const rect = anchorEl.getBoundingClientRect();
      setPos({
        top: rect.bottom + GAP_BELOW_ANCHOR,
        right: Math.max(8, window.innerWidth - rect.right),
      });
    };
    recompute();
    window.addEventListener("resize", recompute);
    window.addEventListener("scroll", recompute, true);
    return () => {
      window.removeEventListener("resize", recompute);
      window.removeEventListener("scroll", recompute, true);
    };
  }, [anchorEl]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      // Don't close if the click is on the anchor itself — the anchor's own
      // onClick toggles `pinsOpen`, and closing here would race the toggle.
      if (
        anchorEl &&
        (anchorEl === e.target || anchorEl.contains(e.target as Node))
      ) {
        return;
      }
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, anchorEl]);

  const pins = data ?? [];
  const isEmpty = !isLoading && pins.length === 0;

  // Fall back to fixed top-right if no anchor was passed (defensive — every
  // current caller supplies one).
  const positionStyle: React.CSSProperties = pos
    ? { top: pos.top, right: pos.right }
    : { top: 48, right: 16 };

  function onJump(messageId: number) {
    onClose();
    // Defer so the popover unmounts before we measure the target row.
    window.setTimeout(() => jumpToMessage(messageId), 50);
  }

  return (
    <div
      ref={ref}
      className={styles.popover}
      role="dialog"
      aria-label="Pinned Messages"
      style={positionStyle}
    >
      <span
        className={styles.arrow}
        style={{ right: ARROW_OFFSET_FROM_RIGHT }}
        aria-hidden="true"
      />

      <header className={styles.header}>
        <PinIcon className={styles.headerIcon} width={24} height={24} />
        <span className={styles.headerTitle}>Pinned Messages</span>
      </header>

      <div className={styles.body}>
        {isLoading && <p className={styles.loading}>Loading…</p>}
        {isEmpty && (
          <div className={styles.empty}>
            <Image
              src="/svg/illustrations/pinned-empty.svg"
              alt=""
              width={120}
              height={120}
              className={styles.emptyIllustration}
            />
            <p className={styles.emptyText}>
              This channel doesn&apos;t have any{"\n"}pinned messages… yet.
            </p>
          </div>
        )}
        {pins.map((m) => {
          const author = m.author?.display_name ?? m.author?.username ?? "Unknown";
          return (
            <article key={m.message_id} className={styles.card}>
              <div className={styles.cardBody}>
                <Avatar
                  alt={author}
                  src={m.author?.avatar_url}
                  seed={m.user_id}
                  size={40}
                  className={styles.cardAvatar}
                />
                <header className={styles.cardHead}>
                  {/* Author name in the pin popover is always rendered green
                      (Discord's --text-positive) regardless of the user's
                      role color in the guild — matches the TOON's .s9 color. */}
                  <span className={styles.cardAuthor}>{author}</span>
                  <span className={styles.cardTime}>{formatMessageTimestamp(m.created_at)}</span>
                </header>
                {m.content && (
                  <div className={styles.cardContent}>
                    <MessageContent content={m.content} jumbo={isJumboEmoji(m.content)} />
                    {m.edited_at && <span className={styles.editedTag}>(edited)</span>}
                  </div>
                )}
              </div>
              {/* Jump button — only revealed on hover (see CSS). */}
              <button
                type="button"
                className={styles.jumpButton}
                onClick={() => onJump(m.message_id)}
                aria-label={`Jump to ${author}'s pinned message`}
              >
                Jump
              </button>
            </article>
          );
        })}
      </div>

      <footer className={styles.protip}>
        <span className={styles.protipLabel}>Protip:</span>{" "}
        <span className={styles.protipText}>
          Users with the &lsquo;Pin Messages&rsquo; permission can pin a message
          from its context menu.
        </span>
      </footer>
    </div>
  );
}
