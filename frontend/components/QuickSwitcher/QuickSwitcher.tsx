"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import useSWR, { mutate } from "swr";
import { fetcher, mutationFetcher } from "@/lib/fetcher";
import { QUICK_SWITCHER_ENDPOINTS, DM_CHANNEL_ENDPOINTS } from "@/api/endpoints";
import { getRecentChannelIds } from "@/lib/recentChannels";
import QuickSwitcherRow from "./QuickSwitcherRow";
import {
  parseQuickSwitcherInput,
  type QuickSwitcherResponse,
  type QuickSwitcherResult,
} from "./types";
import styles from "./QuickSwitcher.module.css";

interface Section {
  title: string | null;
  items: QuickSwitcherResult[];
}

/** Created-DM response shape from `POST /api/users/@me/channels`. */
interface CreatedDm {
  channel_id: number;
}

export default function QuickSwitcher({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [raw, setRaw] = useState("");
  const [debounced, setDebounced] = useState("");
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Snapshot nav history once per open so the list doesn't reshuffle mid-use.
  const recentIds = useMemo(() => getRecentChannelIds(), []);

  const { filter } = parseQuickSwitcherInput(raw);

  // Debounce only the text; the prefix filter applies immediately.
  useEffect(() => {
    const { query } = parseQuickSwitcherInput(raw);
    const t = window.setTimeout(() => setDebounced(query), 110);
    return () => window.clearTimeout(t);
  }, [raw]);

  const { data } = useSWR<QuickSwitcherResponse>(
    QUICK_SWITCHER_ENDPOINTS.search(debounced, filter, recentIds),
    fetcher,
    { keepPreviousData: true },
  );

  const sections = useMemo<Section[]>(() => {
    if (!data) return [];
    if (data.default_view) {
      const out: Section[] = [];
      if (data.previous_channels.length > 0)
        out.push({ title: "Previous Channels", items: data.previous_channels });
      if (data.mentions.length > 0) out.push({ title: "Mentions", items: data.mentions });
      return out;
    }
    return data.results.length > 0 ? [{ title: null, items: data.results }] : [];
  }, [data]);

  // Flatten for keyboard navigation (one index across all sections).
  const flat = useMemo(() => sections.flatMap((s) => s.items), [sections]);

  // Reset highlight to the first row whenever the result set changes.
  useEffect(() => {
    setSelected(0);
  }, [flat]);

  // Keep the highlighted row scrolled into view.
  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const navigate = useCallback(
    async (r: QuickSwitcherResult) => {
      try {
        if (r.type === "guild" && r.server_id != null) {
          router.push(`/channels/${r.server_id}`);
        } else if (r.type === "user") {
          if (r.channel_id != null) {
            router.push(`/channels/@me/${r.channel_id}`);
          } else if (r.user_id != null) {
            const dm = await mutationFetcher<CreatedDm>(DM_CHANNEL_ENDPOINTS.create, {
              method: "POST",
              body: { recipient_id: r.user_id },
            });
            void mutate(DM_CHANNEL_ENDPOINTS.list);
            router.push(`/channels/@me/${dm.channel_id}`);
          }
        } else if (r.channel_id != null) {
          const base = r.server_id != null ? `/channels/${r.server_id}` : "/channels/@me";
          router.push(`${base}/${r.channel_id}`);
        }
      } finally {
        onClose();
      }
    },
    [router, onClose],
  );

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (flat.length === 0) return;
      if (e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey)) {
        e.preventDefault();
        setSelected((i) => (i + 1) % flat.length);
      } else if (e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey)) {
        e.preventDefault();
        setSelected((i) => (i - 1 + flat.length) % flat.length);
      } else if (e.key === "Enter") {
        e.preventDefault();
        const r = flat[selected];
        if (r) void navigate(r);
      }
    },
    [flat, selected, navigate, onClose],
  );

  if (typeof document === "undefined") return null;

  let flatIndex = -1;

  return createPortal(
    <div className={styles.overlay} onMouseDown={onClose} role="presentation">
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label="Quick switcher"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className={styles.inner}>
          <input
            ref={inputRef}
            className={styles.input}
            type="text"
            placeholder="Where would you like to go?"
            aria-label="Quick switcher"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            onKeyDown={onKeyDown}
            spellCheck={false}
            autoComplete="off"
          />

          <div className={styles.resultsWrap}>
            <div className={styles.results} ref={listRef} role="listbox" aria-label="Results">
              {sections.map((section, si) => (
                <div key={section.title ?? `s${si}`}>
                  {section.title && (
                    <div className={styles.sectionHeader}>
                      <span className={styles.sectionLabel}>{section.title}</span>
                    </div>
                  )}
                  {section.items.map((r) => {
                    flatIndex += 1;
                    const idx = flatIndex;
                    return (
                      <QuickSwitcherRow
                        key={`${r.type}-${r.channel_id ?? r.user_id ?? r.server_id}-${idx}`}
                        result={r}
                        selected={idx === selected}
                        onHover={() => setSelected(idx)}
                        onSelect={() => void navigate(r)}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className={styles.protip}>
            <span className={styles.protipLabel}>Protip:</span> Start searches with{" "}
            <kbd className={styles.kbd}>@</kbd> <kbd className={styles.kbd}>#</kbd>{" "}
            <kbd className={styles.kbd}>!</kbd> <kbd className={styles.kbd}>*</kbd> to narrow your
            results.{" "}
            <a
              className={styles.learnMore}
              href="#"
              target="_blank"
              rel="noreferrer"
            >
              Learn more
            </a>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
