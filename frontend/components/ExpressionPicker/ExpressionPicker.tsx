"use client";

import React, { useEffect, useRef, useState } from "react";
import type { UploadedAttachment } from "@/lib/discord";
import EmojiPanel from "./EmojiPanel";
import KaomojiPanel from "./KaomojiPanel";
import StickerPanel from "./StickerPanel";
import GifPanel from "./GifPanel";
import styles from "./ExpressionPicker.module.css";

export type ExpressionTab = "gif" | "sticker" | "emoji" | "kaomoji";

interface Props {
  /** Tab to open on (set by which composer button was clicked). */
  initialTab?: ExpressionTab;
  /** The guild currently being viewed. `null` in DM scope — every server emoji
   *  / sticker is locked behind the Nitro upsell (matches Discord's gate). */
  activeGuildId?: number | null;
  /** Insert text into the composer (emoji char / kaomoji / `:name:`). */
  onInsert: (text: string) => void;
  /** Send a GIF / sticker immediately as a message attachment. */
  onSendAttachment: (attachment: UploadedAttachment) => void;
  onClose: () => void;
  /** Fixed-position anchor. */
  style?: React.CSSProperties;
}

const TABS: { id: ExpressionTab; label: string }[] = [
  { id: "gif", label: "GIFs" },
  { id: "sticker", label: "Stickers" },
  { id: "emoji", label: "Emoji" },
  { id: "kaomoji", label: "^▽^" },
];

/**
 * Discord's expression picker: a four-tab panel (GIFs · Stickers · Emoji ·
 * Kaomoji). Emoji and Kaomoji insert text into the composer; GIFs and Stickers
 * send immediately as a message attachment. All assets are baked into the repo.
 */
export default function ExpressionPicker({
  initialTab = "emoji",
  activeGuildId = null,
  onInsert,
  onSendAttachment,
  onClose,
  style,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<ExpressionTab>(initialTab);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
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
  }, [onClose]);

  return (
    <div ref={ref} className={styles.picker} style={style} role="dialog" aria-label="Expression picker">
      <nav className={styles.tabs} role="tablist" aria-label="Expression Picker Categories">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            className={`${styles.tab} ${tab === t.id ? styles.tabActive : ""}`}
            aria-label={t.id === "kaomoji" ? "Kaomoji" : t.label}
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <div className={styles.body}>
        {tab === "gif" && <GifPanel onSend={onSendAttachment} />}
        {tab === "sticker" && (
          <StickerPanel onSend={onSendAttachment} activeGuildId={activeGuildId} />
        )}
        {tab === "emoji" && (
          <EmojiPanel onSelect={onInsert} activeGuildId={activeGuildId} />
        )}
        {tab === "kaomoji" && <KaomojiPanel onSelect={onInsert} />}
      </div>
    </div>
  );
}
