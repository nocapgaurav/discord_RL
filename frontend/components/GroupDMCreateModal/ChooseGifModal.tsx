"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Image from "next/image";
import { CloseIcon, SearchIcon } from "@/components/icons";
import { useGifData, GifEntry } from "@/lib/useGifData";
import styles from "./ChooseGifModal.module.css";

interface Props {
  onClose: () => void;
  onPick: (asset: string, isVideo: boolean) => void;
}

/**
 * GIF picker with two views:
 *   • Category list — tile per top-level entry in the gif catalog, label
 *     overlaid in the center (Discord's "Trending GIFs", "arbys", …).
 *   • Drill-in — clicking a tile opens just that category's GIFs (the bare
 *     catalog currently has one GIF per category, so the drill-in is a
 *     single-tile view; the structure is ready for a richer catalog).
 *
 * Searching shows a flat grid across all categories.
 */
export default function ChooseGifModal({ onClose, onPick }: Props) {
  const [query, setQuery] = useState("");
  const [drilledSlug, setDrilledSlug] = useState<string | null>(null);
  const { gifs } = useGifData();

  const searchHits = useMemo<GifEntry[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return gifs.filter((g) => g.name.toLowerCase().includes(q));
  }, [gifs, query]);

  const drilled = useMemo<GifEntry[]>(() => {
    if (!drilledSlug) return [];
    // Each top-level catalog entry doubles as both a category label and a
    // single GIF; the drill-in just shows that one entry for now.
    return gifs.filter((g) => g.slug === drilledSlug);
  }, [gifs, drilledSlug]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const inSearch = query.trim().length > 0;
  const inDrill = drilledSlug !== null && !inSearch;
  const drilledName =
    inDrill ? gifs.find((g) => g.slug === drilledSlug)?.name ?? "" : "";

  if (typeof document === "undefined") return null;

  function renderTile(g: GifEntry, withLabel: boolean) {
    const isVideo = g.type === "video";
    return (
      <button
        key={g.slug}
        type="button"
        className={styles.tile}
        onClick={() => onPick(g.asset, isVideo)}
      >
        {isVideo ? (
          <video
            className={styles.media}
            src={g.asset}
            autoPlay
            loop
            muted
            playsInline
          />
        ) : (
          <Image
            className={styles.media}
            src={g.asset}
            alt={g.name}
            width={220}
            height={140}
            unoptimized
          />
        )}
        {withLabel && <span className={styles.tileLabel}>{g.name}</span>}
      </button>
    );
  }

  return createPortal(
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label="Choose GIF"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.modal}>
        <header className={styles.header}>
          <h2 className={styles.title}>Choose GIF</h2>
          <button
            type="button"
            className={styles.closeBtn}
            aria-label="Close"
            onClick={onClose}
          >
            <CloseIcon width={20} height={20} />
          </button>
        </header>

        {inDrill ? (
          <div className={styles.crumbs}>
            <button
              type="button"
              className={styles.backBtn}
              aria-label="Back"
              onClick={() => setDrilledSlug(null)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z" />
              </svg>
            </button>
            <span className={styles.crumbLabel}>{drilledName}</span>
          </div>
        ) : (
          <div className={styles.searchWrap}>
            <SearchIcon className={styles.searchIcon} width={16} height={16} />
            <input
              type="text"
              className={styles.searchInput}
              placeholder="Search Giphy"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
            {query && (
              <button
                type="button"
                className={styles.clearBtn}
                aria-label="Clear search"
                onClick={() => setQuery("")}
              >
                <CloseIcon width={14} height={14} />
              </button>
            )}
          </div>
        )}

        <div className={styles.grid}>
          {inSearch
            ? searchHits.map((g) => renderTile(g, true))
            : inDrill
              ? drilled.map((g) => renderTile(g, false))
              : gifs.map((g) => (
                  <button
                    key={g.slug}
                    type="button"
                    className={styles.tile}
                    onClick={() => setDrilledSlug(g.slug)}
                  >
                    {g.type === "video" ? (
                      <video
                        className={styles.media}
                        src={g.asset}
                        autoPlay
                        loop
                        muted
                        playsInline
                      />
                    ) : (
                      <Image
                        className={styles.media}
                        src={g.asset}
                        alt={g.name}
                        width={220}
                        height={140}
                        unoptimized
                      />
                    )}
                    <span className={styles.tileLabel}>{g.name}</span>
                  </button>
                ))}
          {inSearch && searchHits.length === 0 && (
            <div className={styles.empty}>No GIFs match &ldquo;{query}&rdquo;.</div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
