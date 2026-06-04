"use client";

import Image from "next/image";
import { forwardRef, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import Twemoji from "@/components/Twemoji";
import GuildIcon from "@/components/common/GuildIcon";
import { SearchIcon, ChevronDownIcon, LockIcon } from "@/components/icons";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import { fetcher } from "@/lib/fetcher";
import type { Guild } from "@/lib/discord";
import { useEmojiData, EmojiEntry } from "@/lib/useEmojiData";
import { charFromTwemojiUrl } from "@/lib/twemoji";
import { getRecentEmoji, pushRecentEmoji } from "@/lib/recentEmoji";
import {
  useServerEmojis,
  type GuildEmojiGroup,
  type ServerEmoji,
} from "@/lib/useServerEmojis";
import styles from "./ExpressionPicker.module.css";

interface Props {
  onSelect: (char: string) => void;
  /** Active guild — its emojis are usable; every other guild's emojis are
   *  shown but locked (Discord's Nitro gate). `null` in DM scope locks them all. */
  activeGuildId?: number | null;
}

const RECENT_SLUG = "frequently-used";
const CLOCK = "🕐";

/** A focused-thumbnail descriptor for the footer preview. */
type Focused =
  | { kind: "unicode"; entry: EmojiEntry }
  | { kind: "custom"; emoji: ServerEmoji; guild: Guild; locked: boolean };

/**
 * Emoji tab — mirrors Discord:
 *
 * - Per-guild custom emoji sections rendered first (active guild usable, every
 *   other guild's section is locked behind a Nitro upsell banner).
 * - Frequently-Used row (localStorage-backed, unicode only).
 * - Unicode catalog: collapsible sticky-header categories in a 9-column grid.
 * - Left rail: one icon per guild (with a corner lock badge for non-active
 *   guilds) followed by the unicode category icons.
 * - Footer: focused thumbnail + `:slug:` for unicode, or thumbnail + `:name:`
 *   + "from <Server>" + server-icon chip for custom server emojis.
 */
export default function EmojiPanel({ onSelect, activeGuildId = null }: Props) {
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [focused, setFocused] = useState<Focused | null>(null);
  const { categories: data, all } = useEmojiData();
  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  // Pull the user's guild list so we can fan out emoji fetches per server.
  const { data: guilds } = useSWR<Guild[]>(GUILD_ENDPOINTS.list, fetcher);
  const guildList = useMemo(() => guilds ?? [], [guilds]);
  const { groups: serverGroups } = useServerEmojis(guildList);

  // Sort: active guild first, then everyone else alphabetically. Empty
  // groups (server with zero custom emojis) drop out so we don't render
  // headers with nothing under them.
  const sortedGroups = useMemo(() => {
    const populated = serverGroups.filter((g) => g.emojis.length > 0);
    populated.sort((a, b) => {
      if (a.guild.server_id === activeGuildId) return -1;
      if (b.guild.server_id === activeGuildId) return 1;
      return a.guild.name.localeCompare(b.guild.name);
    });
    return populated;
  }, [serverGroups, activeGuildId]);

  // char → entry, so we can resolve recents (stored as chars) to full entries.
  const byChar = useMemo(() => {
    const m = new Map<string, EmojiEntry>();
    for (const e of all) m.set(e.char, e);
    return m;
  }, [all]);

  const recents = useMemo(() => {
    if (query) return [];
    return getRecentEmoji()
      .map((c) => byChar.get(c))
      .filter((e): e is EmojiEntry => Boolean(e));
  }, [byChar, query]);

  const categories = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return data;
    return data
      .map((c) => ({
        ...c,
        emojis: c.emojis.filter((e) => e.name.includes(q) || e.slug.includes(q)),
      }))
      .filter((c) => c.emojis.length > 0);
  }, [data, query]);

  // Filter server-emoji groups by name when searching.
  const filteredServerGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sortedGroups;
    return sortedGroups
      .map((g) => ({ ...g, emojis: g.emojis.filter((e) => e.name.toLowerCase().includes(q)) }))
      .filter((g) => g.emojis.length > 0);
  }, [sortedGroups, query]);

  function pickUnicode(e: EmojiEntry) {
    pushRecentEmoji(e.char);
    onSelect(e.char);
  }

  function pickCustom(emoji: ServerEmoji, locked: boolean) {
    // Locked emojis are visible but inert — Discord's Nitro gate. No insertion,
    // no Frequently-Used update, and no auto-close: the user can still hover
    // others or change tabs.
    if (locked) return;
    // Most "server" emoji in this clone are standard-unicode glyphs served by
    // codepoint (e.g. /emoji/svg/1f525.svg → 🔥). Insert the real char so the
    // plain-textarea composer shows the glyph (not literal `:fire:`) and the
    // sent message renders it regardless of slug-name matching. Fall back to a
    // `:name:` shortcode only for genuinely custom (non-codepoint) uploads.
    const char = charFromTwemojiUrl(emoji.image_url);
    if (char) {
      pushRecentEmoji(char);
      onSelect(char);
      return;
    }
    // Genuinely custom (uploaded) emoji → insert Discord's `<:name:id>` token
    // (`<a:name:id>` when animated). The message renderer resolves the id back
    // to the emoji image; a bare `:name:` shortcode would only match the
    // unicode set and render as literal text.
    onSelect(
      emoji.is_animated === 1
        ? `<a:${emoji.name}:${emoji.emoji_id}>`
        : `<:${emoji.name}:${emoji.emoji_id}>`,
    );
  }

  function toggle(slug: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });
  }

  function jump(slug: string) {
    sectionRefs.current[slug]?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className={styles.panel}>
      <div className={styles.emojiSearchRow}>
        <div className={styles.searchInputWrap}>
          <SearchIcon width={16} height={16} className={styles.emojiSearchIcon} />
          <input
            className={styles.emojiSearch}
            placeholder="Find the perfect emoji"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus
          />
        </div>
        <span className={styles.emojiClap} aria-hidden="true">
          <Twemoji char="👏" size={22} />
        </span>
      </div>

      <div className={styles.emojiBody}>
        <nav className={styles.emojiRail} aria-label="Emoji categories">
          {/* Per-guild rail icons — active guild's icon is plain; every other
              guild gets a small lock badge in the corner (matches Discord). */}
          {sortedGroups.map((g) => {
            const isLocked = g.guild.server_id !== activeGuildId;
            const sectionKey = serverSectionKey(g.guild.server_id);
            return (
              <button
                key={`rail-${g.guild.server_id}`}
                type="button"
                className={styles.emojiRailIcon}
                title={g.guild.name}
                aria-label={g.guild.name}
                onClick={() => jump(sectionKey)}
              >
                <span className={styles.emojiRailGuild}>
                  <GuildIcon
                    name={g.guild.name}
                    iconUrl={g.guild.icon_url}
                    size={32}
                    className={styles.emojiRailGuildImg}
                  />
                  {isLocked && (
                    <span className={styles.emojiRailLock} aria-hidden="true">
                      <LockIcon width={10} height={10} />
                    </span>
                  )}
                </span>
              </button>
            );
          })}
          {sortedGroups.length > 0 && <span className={styles.emojiRailDivider} aria-hidden="true" />}
          {recents.length > 0 && (
            <button
              type="button"
              className={styles.emojiRailIcon}
              title="Frequently Used"
              aria-label="Frequently Used"
              onClick={() => jump(RECENT_SLUG)}
            >
              <Twemoji char={CLOCK} size={20} />
            </button>
          )}
          {data.map((cat) => (
            <button
              key={cat.slug}
              type="button"
              className={styles.emojiRailIcon}
              title={cat.name}
              aria-label={cat.name}
              onClick={() => jump(cat.slug)}
            >
              <Twemoji char={cat.emojis[0]?.char ?? "🙂"} size={20} />
            </button>
          ))}
        </nav>

        <div className={styles.emojiMain}>
          <div className={styles.scroll}>
            {/* Per-guild custom emoji sections — active guild first (usable),
                others locked. Each locked section pairs with the "Get Nitro"
                banner inside `ServerEmojiSection` itself. */}
            {filteredServerGroups.map((group) => (
              <ServerEmojiSection
                key={`server-${group.guild.server_id}`}
                ref={(el) => {
                  sectionRefs.current[serverSectionKey(group.guild.server_id)] = el;
                }}
                group={group}
                locked={group.guild.server_id !== activeGuildId}
                collapsed={collapsed.has(serverSectionKey(group.guild.server_id))}
                onToggle={() => toggle(serverSectionKey(group.guild.server_id))}
                onPick={(e) => pickCustom(e, group.guild.server_id !== activeGuildId)}
                onFocus={(e) =>
                  setFocused({
                    kind: "custom",
                    emoji: e,
                    guild: group.guild,
                    locked: group.guild.server_id !== activeGuildId,
                  })
                }
              />
            ))}

            {categories.length === 0 &&
              filteredServerGroups.length === 0 &&
              data.length > 0 && <p className={styles.empty}>No emoji found.</p>}

            {recents.length > 0 && (
              <section
                ref={(el) => {
                  sectionRefs.current[RECENT_SLUG] = el;
                }}
              >
                <h3 className={styles.catLabel}>Frequently Used</h3>
                <div className={styles.emojiGrid}>
                  {recents.map((e) => (
                    <button
                      key={"recent-" + e.code + e.slug}
                      type="button"
                      className={styles.emojiBtn}
                      title={`:${e.slug}:`}
                      onClick={() => pickUnicode(e)}
                      onMouseEnter={() => setFocused({ kind: "unicode", entry: e })}
                      onFocus={() => setFocused({ kind: "unicode", entry: e })}
                    >
                      <Twemoji char={e.char} size={28} />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {categories.map((cat) => {
              const isCollapsed = collapsed.has(cat.slug);
              return (
                <section
                  key={cat.slug}
                  ref={(el) => {
                    sectionRefs.current[cat.slug] = el;
                  }}
                >
                  <button
                    type="button"
                    className={styles.catLabelBtn}
                    onClick={() => toggle(cat.slug)}
                    aria-expanded={!isCollapsed}
                  >
                    <span>{cat.name}</span>
                    <ChevronDownIcon
                      width={16}
                      height={16}
                      className={`${styles.catChevron} ${isCollapsed ? styles.catChevronUp : ""}`}
                    />
                  </button>
                  {!isCollapsed && (
                    <div className={styles.emojiGrid}>
                      {cat.emojis.map((e) => (
                        <button
                          key={e.code + e.slug}
                          type="button"
                          className={styles.emojiBtn}
                          title={`:${e.slug}:`}
                          onClick={() => pickUnicode(e)}
                          onMouseEnter={() => setFocused({ kind: "unicode", entry: e })}
                          onFocus={() => setFocused({ kind: "unicode", entry: e })}
                        >
                          <Twemoji char={e.char} size={28} />
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          {focused && <EmojiFooter focused={focused} />}
        </div>
      </div>
    </div>
  );
}

/* ─── Server-emoji section + footer (factored out for readability) ─────── */

interface ServerEmojiSectionProps {
  group: GuildEmojiGroup;
  locked: boolean;
  collapsed: boolean;
  onToggle: () => void;
  onPick: (emoji: ServerEmoji) => void;
  onFocus: (emoji: ServerEmoji) => void;
}

// forwardRef so the parent can scrollIntoView into this section from the left
// rail. `<section>` doesn't accept a parent-supplied ref otherwise.
const ServerEmojiSection = forwardRef<HTMLElement, ServerEmojiSectionProps>(
  function ServerEmojiSection(
    { group, locked, collapsed, onToggle, onPick, onFocus },
    ref,
  ) {
    return (
      <section ref={ref}>
        <button
          type="button"
          className={styles.catLabelBtn}
          onClick={onToggle}
          aria-expanded={!collapsed}
        >
          <span className={styles.serverHeaderLabel}>
            <GuildIcon
              name={group.guild.name}
              iconUrl={group.guild.icon_url}
              size={16}
              className={styles.serverHeaderIcon}
            />
            <span>{group.guild.name}</span>
          </span>
          <ChevronDownIcon
            width={16}
            height={16}
            className={`${styles.catChevron} ${collapsed ? styles.catChevronUp : ""}`}
          />
        </button>
        {!collapsed && (
          <div className={locked ? styles.serverEmojiWrapLocked : undefined}>
            <div className={styles.emojiGrid}>
              {group.emojis.map((emoji) => (
                <button
                  key={emoji.emoji_id}
                  type="button"
                  className={`${styles.emojiBtn} ${locked ? styles.emojiBtnLocked : ""}`}
                  title={`:${emoji.name}:`}
                  aria-disabled={locked || undefined}
                  onClick={() => onPick(emoji)}
                  onMouseEnter={() => onFocus(emoji)}
                  onFocus={() => onFocus(emoji)}
                >
                  <Image
                    src={emoji.image_url}
                    alt={`:${emoji.name}:`}
                    width={28}
                    height={28}
                    unoptimized={emoji.is_animated === 1}
                    className={styles.customEmojiImg}
                  />
                </button>
              ))}
            </div>
            {locked && (
              <div className={styles.nitroBanner}>
                <span className={styles.nitroBannerLock} aria-hidden="true">
                  <LockIcon width={16} height={16} />
                </span>
                <div className={styles.nitroBannerText}>
                  Join <strong>{group.guild.name}</strong> emoji and animated emoji from across
                  your servers with <strong>Nitro</strong>.
                </div>
                <button type="button" className={styles.nitroBannerBtn} disabled>
                  Get Nitro
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    );
  },
);

/* ─── Footer that switches shape between unicode and custom emojis ────── */

function EmojiFooter({ focused }: { focused: Focused }) {
  if (focused.kind === "unicode") {
    return (
      <div className={styles.emojiFooter}>
        <Twemoji char={focused.entry.char} size={32} />
        <span className={styles.emojiFooterCode}>:{focused.entry.slug}:</span>
      </div>
    );
  }
  const { emoji, guild } = focused;
  return (
    <div className={styles.emojiFooter}>
      <Image
        src={emoji.image_url}
        alt={`:${emoji.name}:`}
        width={28}
        height={28}
        unoptimized={emoji.is_animated === 1}
        className={styles.emojiFooterCustomImg}
      />
      <div className={styles.emojiFooterMeta}>
        <span className={styles.emojiFooterCode}>:{emoji.name}:</span>
        <span className={styles.emojiFooterPack}>
          from <strong>{guild.name}</strong>
        </span>
      </div>
      <span className={styles.emojiFooterGuildIcon} aria-hidden="true">
        <GuildIcon name={guild.name} iconUrl={guild.icon_url} size={24} />
      </span>
    </div>
  );
}

/** Stable React key + ref bucket id for a guild's emoji section. */
function serverSectionKey(serverId: number): string {
  return `server-${serverId}`;
}
