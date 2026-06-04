"use client";

import { useMemo, useState } from "react";
import { SearchIcon } from "@/components/icons";
import { useKaomojiData } from "@/lib/useKaomojiData";
import styles from "./ExpressionPicker.module.css";

interface Props {
  onSelect: (text: string) => void;
}

/** Kaomoji tab — categorized text faces, searchable by category name. */
export default function KaomojiPanel({ onSelect }: Props) {
  const [query, setQuery] = useState("");
  const { categories } = useKaomojiData();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => c.name.toLowerCase().includes(q));
  }, [categories, query]);

  return (
    <div className={styles.panel}>
      <div className={styles.searchRow}>
        <input
          className={styles.search}
          placeholder="Search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
        <SearchIcon width={16} height={16} className={styles.searchIcon} />
      </div>
      <div className={styles.scroll}>
        {filtered.length === 0 && categories.length > 0 && <p className={styles.empty}>No kaomoji found.</p>}
        {filtered.map((cat) => (
          <section key={cat.slug}>
            <h3 className={styles.catLabel}>{cat.name}</h3>
            <div className={styles.kaomojiGrid}>
              {cat.kaomojis.map((k) => (
                <button
                  key={k}
                  type="button"
                  className={styles.kaomojiBtn}
                  onClick={() => onSelect(k)}
                >
                  {k}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
