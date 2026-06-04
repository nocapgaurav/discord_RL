"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Twemoji from "@/components/Twemoji";
import {
  SearchIcon,
  ClockIcon,
  SmileyIcon,
  LeafIcon,
  FoodIcon,
  ActivityIcon,
  TravelIcon,
  ObjectsIcon,
  SymbolsIcon,
  FlagIcon,
} from "@/components/icons";
import { useEmojiData, EmojiEntry, EmojiCategory } from "@/lib/useEmojiData";
import { getRecentEmoji, pushRecentEmoji } from "@/lib/recentEmoji";
import styles from "./EmojiPicker.module.css";

interface Props {
  onSelect: (char: string) => void;
  onClose: () => void;
  /** Anchor position (fixed). Defaults to bottom-right of the viewport. */
  style?: React.CSSProperties;
}

type IconComponent = React.ComponentType<{ width?: number; height?: number; className?: string }>;

/**
 * Discord-style emoji picker.
 *
 * Layout: 498x509px with a header (search), left rail (category tabs),
 * scrollable grid (9-col x 48px tiles, sticky section headers), and a footer
 * preview that updates on hover. Reuses our `useEmojiData()` dataset and
 * `recentEmoji` localStorage for the Frequently Used section.
 */
export default function EmojiPicker({ onSelect, onClose, style }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const [query, setQuery] = useState("");
  const [hovered, setHovered] = useState<EmojiEntry | null>(null);
  const [activeSlug, setActiveSlug] = useState<string>("frequently-used");
  const [recent, setRecent] = useState<string[]>([]);
  const { categories: data, all } = useEmojiData();

  // Load recent emojis once on mount.
  useEffect(() => {
    setRecent(getRecentEmoji());
  }, []);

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

  // Map our data's category slugs to icons. Slugs in emoji-data.json use
  // underscores (e.g. `smileys_emotion`), not hyphens — mismatching the key
  // here is what caused half the rail to fall back to SmileyIcon.
  const categoryIcon = useMemo<Record<string, IconComponent>>(
    () => ({
      smileys_emotion: SmileyIcon,
      people_body: SmileyIcon,
      animals_nature: LeafIcon,
      food_drink: FoodIcon,
      activities: ActivityIcon,
      travel_places: TravelIcon,
      objects: ObjectsIcon,
      symbols: SymbolsIcon,
      flags: FlagIcon,
    }),
    [],
  );

  // The list of category tabs in the left rail (recent always first).
  const railCategories = useMemo<{ slug: string; name: string; Icon: IconComponent }[]>(
    () => [
      { slug: "frequently-used", name: "Frequently Used", Icon: ClockIcon },
      ...data.map((c) => ({
        slug: c.slug,
        name: c.name,
        Icon: categoryIcon[c.slug] ?? SmileyIcon,
      })),
    ],
    [data, categoryIcon],
  );

  // Filter the grid by search query (matches name or slug).
  const filteredCategories = useMemo<EmojiCategory[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return data;
    return data
      .map((c) => ({
        ...c,
        emojis: c.emojis.filter((e) => e.name.includes(q) || e.slug.includes(q)),
      }))
      .filter((c) => c.emojis.length > 0);
  }, [data, query]);

  // The Frequently Used row uses the recent localStorage list. When searching,
  // hide it (Discord doesn't show the recent section inside search results).
  const frequentlyUsed = useMemo<EmojiEntry[]>(() => {
    if (query.trim()) return [];
    if (recent.length === 0) return [];
    const bySlugOrChar = new Map<string, EmojiEntry>();
    for (const e of all) bySlugOrChar.set(e.char, e);
    return recent
      .map((c) => bySlugOrChar.get(c))
      .filter((e): e is EmojiEntry => Boolean(e));
  }, [recent, all, query]);

  const handlePick = (e: EmojiEntry) => {
    pushRecentEmoji(e.char);
    setRecent(getRecentEmoji());
    onSelect(e.char);
  };

  // Click in the left rail → scroll to that section.
  const scrollToSection = (slug: string) => {
    const el = sectionRefs.current[slug];
    if (el && gridRef.current) {
      gridRef.current.scrollTo({ top: el.offsetTop - gridRef.current.offsetTop, behavior: "smooth" });
    }
    setActiveSlug(slug);
  };

  // Update the active rail icon based on which section is at the top of the grid.
  const onGridScroll = () => {
    const grid = gridRef.current;
    if (!grid) return;
    const top = grid.scrollTop + 8;
    let nextActive = activeSlug;
    for (const cat of railCategories) {
      const el = sectionRefs.current[cat.slug];
      if (!el) continue;
      const offset = el.offsetTop - grid.offsetTop;
      if (offset <= top) nextActive = cat.slug;
    }
    if (nextActive !== activeSlug) setActiveSlug(nextActive);
  };

  return (
    <div ref={ref} className={styles.picker} style={style} role="dialog" aria-label="Emoji picker">
      {/* Header — search input */}
      <div className={styles.header}>
        <div className={styles.searchBox}>
          <SearchIcon width={16} height={16} className={styles.searchIcon} />
          <input
            className={styles.searchInput}
            placeholder="Find the perfect emoji"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
            aria-label="Search"
          />
        </div>
      </div>

      {/* Body — left rail + scrollable grid */}
      <div className={styles.body}>
        <nav className={styles.rail} aria-label="Emoji categories">
          {railCategories.map(({ slug, name, Icon }) => (
            <button
              key={slug}
              type="button"
              className={`${styles.railBtn} ${activeSlug === slug ? styles.railBtnActive : ""}`}
              aria-label={name}
              onClick={() => scrollToSection(slug)}
            >
              <Icon width={24} height={24} />
            </button>
          ))}
        </nav>

        <div className={styles.grid} ref={gridRef} onScroll={onGridScroll}>
          {/* Frequently Used (skipped while searching). */}
          {frequentlyUsed.length > 0 && (
            <section
              ref={(el) => {
                sectionRefs.current["frequently-used"] = el;
              }}
              className={styles.section}
            >
              <h3 className={styles.sectionHeader}>
                <ClockIcon width={16} height={16} className={styles.sectionIcon} />
                <span className={styles.sectionLabel}>Frequently Used</span>
              </h3>
              <ul className={styles.emojis}>
                {frequentlyUsed.map((e) => (
                  <li key={`recent-${e.char}`}>
                    <button
                      type="button"
                      className={styles.emojiBtn}
                      title={`:${e.slug}:`}
                      onMouseEnter={() => setHovered(e)}
                      onFocus={() => setHovered(e)}
                      onClick={() => handlePick(e)}
                    >
                      <Twemoji char={e.char} size={32} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Category sections. */}
          {filteredCategories.length === 0 && data.length > 0 && (
            <p className={styles.empty}>No emoji found.</p>
          )}
          {filteredCategories.map((cat) => {
            const Icon = categoryIcon[cat.slug] ?? SmileyIcon;
            return (
              <section
                key={cat.slug}
                ref={(el) => {
                  sectionRefs.current[cat.slug] = el;
                }}
                className={styles.section}
              >
                <h3 className={styles.sectionHeader}>
                  <Icon width={16} height={16} className={styles.sectionIcon} />
                  <span className={styles.sectionLabel}>{cat.name}</span>
                </h3>
                <ul className={styles.emojis}>
                  {cat.emojis.map((e) => (
                    <li key={e.code + e.slug}>
                      <button
                        type="button"
                        className={styles.emojiBtn}
                        title={`:${e.slug}:`}
                        onMouseEnter={() => setHovered(e)}
                        onFocus={() => setHovered(e)}
                        onClick={() => handlePick(e)}
                      >
                        <Twemoji char={e.char} size={32} />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </div>

      {/* Footer — hover preview */}
      {hovered && (
        <div className={styles.footer}>
          <span className={styles.footerEmoji}>
            <Twemoji char={hovered.char} size={28} />
          </span>
          <span className={styles.footerName}>:{hovered.slug}:</span>
        </div>
      )}
    </div>
  );
}
