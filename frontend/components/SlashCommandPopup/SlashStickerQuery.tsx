"use client";

import { useMemo } from "react";
import StickerRenderer from "@/components/common/StickerRenderer";
import { useStickerData, StickerEntry } from "@/lib/useStickerData";
import type { UploadedAttachment } from "@/lib/discord";
import styles from "./SlashQuery.module.css";

interface Props {
  query: string;
  onSend: (attachment: UploadedAttachment) => void;
}

function toAttachment(s: StickerEntry): UploadedAttachment {
  const isLottie = s.format === "lottie";
  return {
    file_url: s.asset,
    file_name: `${s.name}.${isLottie ? "json" : "png"}`,
    file_size: null,
    mime_type: isLottie ? "application/json" : "image/png",
    width: 160,
    height: 160,
    description: s.name,
  };
}

interface Hit {
  sticker: StickerEntry;
  packName: string;
}

export default function SlashStickerQuery({ query, onSend }: Props) {
  const { packs } = useStickerData();

  const hits: Hit[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out: Hit[] = [];
    for (const pack of packs) {
      for (const s of pack.stickers) {
        const match = !q || s.name.toLowerCase().includes(q) || s.tags.toLowerCase().includes(q);
        if (match) out.push({ sticker: s, packName: pack.name });
        if (out.length >= 20) break;
      }
      if (out.length >= 20) break;
    }
    return out;
  }, [packs, query]);

  if (hits.length === 0) return null;

  return (
    <div className={styles.popup}>
      <div className={styles.header}>
        <span className={styles.headerLabel}>
          {query ? `Stickers matching ${query}` : "Your stickers"}
        </span>
      </div>
      <div className={styles.stickerList}>
        {hits.map(({ sticker, packName }) => {
          const select = () => onSend(toAttachment(sticker));
          return (
          <button
            key={sticker.id}
            type="button"
            className={styles.stickerRow}
            onMouseDown={(e) => {
              e.preventDefault();
              select();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                select();
              }
            }}
          >
            <StickerRenderer
              asset={sticker.asset}
              format={sticker.format}
              size={32}
              alt={sticker.name}
            />
            <span className={styles.stickerName}>{sticker.name}</span>
            <span className={styles.stickerPack}>{packName}</span>
          </button>
          );
        })}
      </div>
    </div>
  );
}
