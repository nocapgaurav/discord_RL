"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import useSWR, { mutate } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { USER_ENDPOINTS } from "@/api/endpoints";
import { CloseIcon, EmojiIcon } from "@/components/icons";
import Avatar from "@/components/common/Avatar";
import EmojiPicker from "@/components/EmojiPicker";
import { statusColor } from "@/lib/statusColor";
import styles from "./SetStatusModal.module.css";

interface UserData {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  banner_color: string | null;
  status: string;
}

interface CustomStatusData {
  text: string | null;
  emoji: string | null;
  expires_at: string | null;
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  user: UserData;
}

type ExpiryOption = "24hours" | "4hours" | "1hour" | "30min" | "never";

const OPTIONS: ExpiryOption[] = ["24hours", "4hours", "1hour", "30min", "never"];

function addOffset(now: Date, option: ExpiryOption): Date | null {
  if (option === "never") return null;
  const t = new Date(now);
  if (option === "30min") t.setMinutes(t.getMinutes() + 30);
  else if (option === "1hour") t.setHours(t.getHours() + 1);
  else if (option === "4hours") t.setHours(t.getHours() + 4);
  else if (option === "24hours") t.setDate(t.getDate() + 1);
  return t;
}

function fmtTime(d: Date): string {
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function optionLabel(option: ExpiryOption, now: Date): string {
  if (option === "never") return "Don't clear";
  const t = addOffset(now, option)!;
  if (option === "24hours") return `24 hours (tomorrow at ${fmtTime(t)})`;
  if (option === "4hours") return `4 hours (${fmtTime(t)})`;
  if (option === "1hour") return `1 hour (${fmtTime(t)})`;
  return `30 minutes (${fmtTime(t)})`;
}

function triggerLabel(option: ExpiryOption, now: Date): string {
  if (option === "never") return "Don't clear";
  const t = addOffset(now, option)!;
  if (option === "24hours") return `Clear tomorrow at ${fmtTime(t)}`;
  if (option === "4hours") return `Clear in 4 hours at ${fmtTime(t)}`;
  if (option === "1hour") return `Clear in 1 hour at ${fmtTime(t)}`;
  return `Clear in 30 minutes at ${fmtTime(t)}`;
}

export default function SetStatusModal({ isOpen, onClose, user }: Props) {
  const { data: savedStatus } = useSWR<CustomStatusData>(
    isOpen ? USER_ENDPOINTS.customStatus : null,
    fetcher
  );

  const [statusText, setStatusText] = useState("");
  const [expiry, setExpiry] = useState<ExpiryOption>("24hours");
  const [expiryOpen, setExpiryOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [emojiAnchorRect, setEmojiAnchorRect] = useState<DOMRect | null>(null);
  const [saving, setSaving] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const emojiBtnRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const now = new Date();

  useEffect(() => {
    if (savedStatus) {
      // Re-hydrate the input with the saved emoji prefixed to the saved text
      // — emojis live inline inside the textbox, the separate `emoji` slot
      // is gone.
      const emoji = savedStatus.emoji ?? "";
      const text = savedStatus.text ?? "";
      setStatusText(emoji && text ? `${emoji} ${text}` : emoji || text);
      if (!savedStatus.expires_at) {
        setExpiry("never");
      } else {
        const msLeft = new Date(savedStatus.expires_at).getTime() - Date.now();
        const minutesLeft = msLeft / 60_000;
        if (minutesLeft <= 35) setExpiry("30min");
        else if (minutesLeft <= 70) setExpiry("1hour");
        else if (minutesLeft <= 250) setExpiry("4hours");
        else setExpiry("24hours");
      }
    }
  }, [savedStatus]);

  // Reset transient state on close so a re-open doesn't show stale draft.
  useEffect(() => {
    if (!isOpen) {
      setEmojiOpen(false);
      setEmojiAnchorRect(null);
      setExpiryOpen(false);
    }
  }, [isOpen]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (expiryOpen) setExpiryOpen(false);
        else onClose();
      }
    },
    [onClose, expiryOpen]
  );

  useEffect(() => {
    if (isOpen) document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, handleKeyDown]);

  useEffect(() => {
    if (!expiryOpen) return;
    function handleOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setExpiryOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [expiryOpen]);

  if (!isOpen) return null;

  async function handleSave() {
    setSaving(true);
    try {
      const t = addOffset(new Date(), expiry);
      await mutationFetcher(USER_ENDPOINTS.customStatus, {
        method: "PUT",
        body: {
          text: statusText.trim() || null,
          // Emojis are typed inline into the textbox now; we store the full
          // text and leave `emoji` null. The mini-profile bubble & user-panel
          // secondary line both render `text` as-is, so emojis flow through.
          emoji: null,
          expires_at: t ? t.toISOString() : null,
        },
      });
      await Promise.all([
        mutate(USER_ENDPOINTS.customStatus),
        mutate(USER_ENDPOINTS.me),
      ]);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  const previewName = user.display_name || user.username;
  const bannerBg = user.banner_color ?? "#ec449c";

  return (
    <div
      className={styles.overlay}
      onClick={(e) => {
        // Only close on a true backdrop click — clicks bubbling up from the
        // EmojiPicker (which is a sibling of `.dialog` inside this overlay)
        // would otherwise dismiss the whole modal mid-emoji-insert.
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Set your status"
    >
      <div className={styles.dialog} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className={styles.header}>
          <h2 className={styles.title}>Set your status</h2>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close">
            <CloseIcon width={20} height={20} />
          </button>
        </div>

        {/* Mini profile preview */}
        <div className={styles.previewCard}>
          <div className={styles.previewBanner} style={{ backgroundColor: bannerBg }} />
          <div className={styles.previewBody}>
            <div className={styles.previewAvatarRow}>
              <div className={styles.previewAvatarWrap}>
                <div className={styles.previewAvatarRing}>
                  <Avatar
                    src={user.avatar_url}
                    alt={previewName}
                    size={80}
                    seed={user.user_id}
                  />
                </div>
                <span
                  className={styles.previewStatusDot}
                  style={{ backgroundColor: statusColor(user.status) }}
                />
              </div>
              <div className={styles.previewBubble}>
                {statusText || "What's on your mind?"}
              </div>
            </div>
            <div className={styles.previewName}>{previewName}</div>
            <div className={styles.previewUsernameRow}>
              <span className={styles.previewUsername}>{user.username}</span>
              <span className={styles.previewLegacyBadge}>#</span>
            </div>
          </div>
        </div>

        {/* Status input */}
        <div className={styles.body}>
          <div className={styles.fieldLabel}>Status</div>
          <div className={styles.inputWrap}>
            <button
              ref={emojiBtnRef}
              type="button"
              className={styles.inputEmoji}
              aria-label="Select Custom Status Emoji"
              onClick={() => {
                const el = emojiBtnRef.current;
                if (!el) return;
                setEmojiAnchorRect(el.getBoundingClientRect());
                setEmojiOpen((o) => !o);
              }}
            >
              <EmojiIcon width={20} height={20} />
            </button>
            <input
              ref={inputRef}
              className={styles.input}
              type="text"
              maxLength={128}
              placeholder="What's on your mind?"
              value={statusText}
              onChange={(e) => setStatusText(e.target.value)}
              autoFocus
            />
            {statusText && (
              <button
                type="button"
                className={styles.inputClearBtn}
                aria-label="Clear status text"
                onClick={() => setStatusText("")}
              >
                <CloseIcon width={14} height={14} />
              </button>
            )}
          </div>
        </div>

        {/* Footer: expiry trigger (left) + Save (right) */}
        <div className={styles.footer}>
          <div className={styles.expiryWrap} ref={dropdownRef}>
            <button
              type="button"
              className={styles.expiryBtn}
              onClick={() => setExpiryOpen((o) => !o)}
            >
              <span>{triggerLabel(expiry, now)}</span>
              <svg
                className={`${styles.expiryChevron} ${expiryOpen ? styles.expiryChevronOpen : ""}`}
                viewBox="0 0 16 16"
                width={16}
                height={16}
                fill="currentColor"
                aria-hidden
              >
                <path d="M3.7 5.7a1 1 0 0 1 1.4 0L8 8.6l2.9-2.9a1 1 0 1 1 1.4 1.4l-3.6 3.6a1 1 0 0 1-1.4 0L3.7 7.1a1 1 0 0 1 0-1.4Z" />
              </svg>
            </button>
            {expiryOpen && (
              <div className={styles.expiryDropdown}>
                <div className={styles.expiryHeader}>Clear after</div>
                {OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    className={`${styles.expiryOption} ${expiry === opt ? styles.expiryOptionActive : ""}`}
                    onClick={() => {
                      setExpiry(opt);
                      setExpiryOpen(false);
                    }}
                  >
                    <span>{optionLabel(opt, now)}</span>
                    {expiry === opt && (
                      <svg
                        className={styles.expiryCheck}
                        viewBox="0 0 24 24"
                        width={16}
                        height={16}
                        fill="currentColor"
                        aria-hidden
                      >
                        <path d="M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z" />
                      </svg>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            className={styles.saveBtn}
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
      {emojiOpen && emojiAnchorRect && (
        <EmojiPicker
          // Positions the 498×509 picker to the LEFT of the modal (no
          // complete overlap — they sit side by side with an 8px gap) and
          // vertically aligned with the emoji button's top. If there is no
          // room on the left, fall back to anchoring at the button.
          style={(() => {
            const W = 498;
            const H = 509;
            const M = 8;
            const left = Math.max(
              M,
              Math.min(
                emojiAnchorRect.left - W - M,
                window.innerWidth - W - M,
              ),
            );
            const top = Math.max(
              M,
              Math.min(emojiAnchorRect.top, window.innerHeight - H - M),
            );
            return { position: "fixed", left, top, zIndex: 1000 };
          })()}
          onSelect={(char) => {
            // Insert the emoji into the textbox at the current cursor
            // position. After insert, restore focus and move the caret to
            // just after the emoji. The picker STAYS OPEN so the user can
            // keep adding more emojis / characters — close by clicking the
            // picker's X, hitting Escape, or clicking outside the picker.
            setStatusText((prev) => {
              const el = inputRef.current;
              if (!el) return prev + char;
              const start = el.selectionStart ?? prev.length;
              const end = el.selectionEnd ?? prev.length;
              const next = prev.slice(0, start) + char + prev.slice(end);
              window.requestAnimationFrame(() => {
                const node = inputRef.current;
                if (!node) return;
                node.focus();
                const caret = start + char.length;
                node.setSelectionRange(caret, caret);
              });
              return next;
            });
          }}
          onClose={() => setEmojiOpen(false)}
        />
      )}
    </div>
  );
}
