"use client";

import { useMemo } from "react";
import Image from "next/image";
import { useGifData, GifEntry } from "@/lib/useGifData";
import type { UploadedAttachment } from "@/lib/discord";
import styles from "./SlashQuery.module.css";

interface Props {
  query: string;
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

export default function SlashGifQuery({ query, onSend }: Props) {
  const { gifs } = useGifData();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return gifs.slice(0, 20);
    return gifs.filter((g) => g.name.toLowerCase().includes(q)).slice(0, 20);
  }, [gifs, query]);

  if (filtered.length === 0) return null;

  return (
    <div className={styles.popup}>
      <div className={styles.header}>
        <span className={styles.headerLabel}>
          {query ? `GIF content matching ${query}` : "Popular GIFs"}
        </span>
      </div>
      <div className={styles.gifStrip}>
        {filtered.map((g) => {
          // Shared selection handler — wire it to onMouseDown (mouse path,
          // preventDefault keeps the composer input focused) AND onKeyDown
          // (keyboard path: Enter/Space, preventDefault suppresses the
          // native button's synthesized click so this doesn't double-fire).
          const select = () => onSend(toAttachment(g));
          return (
            <button
              key={g.slug}
              type="button"
              className={styles.gifTile}
              title={g.name}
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
            {g.type === "video" ? (
              <video
                className={styles.gifMedia}
                src={g.asset}
                autoPlay
                loop
                muted
                playsInline
                preload="metadata"
                disablePictureInPicture
                disableRemotePlayback
                controls={false}
              />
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
            </button>
          );
        })}
      </div>
    </div>
  );
}
