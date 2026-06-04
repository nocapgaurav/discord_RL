"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { SearchIcon } from "@/components/icons";
import { useGifData, GifEntry } from "@/lib/useGifData";
import type { UploadedAttachment } from "@/lib/discord";
import styles from "./ExpressionPicker.module.css";

interface Props {
  onSend: (attachment: UploadedAttachment) => void;
}

function toAttachment(g: GifEntry): UploadedAttachment {
  const ext = g.asset.split(".").pop() ?? "gif";
  return {
    file_url: g.asset,
    file_name: `${g.slug}.${ext}`,
    file_size: null,
    mime_type: g.type === "video" ? `video/${ext}` : `image/${ext}`,
    width: 230,
    height: 110,
    description: g.name,
  };
}

/** GIFs tab — curated category tiles (Tenor is baked offline). Click sends one. */
export default function GifPanel({ onSend }: Props) {
  const [query, setQuery] = useState("");
  const { gifs, isLoading } = useGifData();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return gifs;
    return gifs.filter((g) => g.name.toLowerCase().includes(q));
  }, [gifs, query]);

  return (
    <div className={styles.panel}>
      <div className={styles.searchRow}>
        <input
          className={styles.search}
          placeholder="Search Tenor"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
        <SearchIcon width={16} height={16} className={styles.searchIcon} />
      </div>
      <div className={styles.scroll}>
        {isLoading && <p className={styles.empty}>Loading GIFs…</p>}
        {!isLoading && filtered.length === 0 && <p className={styles.empty}>No GIFs found.</p>}
        <div className={styles.gifGrid}>
          {filtered.map((g) => (
            <button
              key={g.slug}
              type="button"
              className={styles.gifTile}
              title={g.name}
              onClick={() => onSend(toAttachment(g))}
            >
              {g.type === "video" ? (
                <video className={styles.gifMedia} src={g.asset} autoPlay loop muted playsInline />
              ) : (
                <Image
                  className={styles.gifMedia}
                  src={g.asset}
                  alt={g.name}
                  width={230}
                  height={110}
                  unoptimized
                />
              )}
              <span className={styles.gifLabel}>{g.name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
