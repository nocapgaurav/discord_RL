"use client";

import Image from "next/image";
import { forwardRef, useMemo, useRef, useState } from "react";
import useSWR from "swr";
import { SearchIcon, ChevronDownIcon, CloseIcon, LockIcon } from "@/components/icons";
import GuildIcon from "@/components/common/GuildIcon";
import StickerRenderer from "@/components/common/StickerRenderer";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import { fetcher } from "@/lib/fetcher";
import type { Guild, UploadedAttachment } from "@/lib/discord";
import { useStickerData, StickerEntry, StickerPackEntry } from "@/lib/useStickerData";
import {
  useServerStickers,
  type GuildStickerGroup,
  type ServerSticker,
} from "@/lib/useServerStickers";
import styles from "./ExpressionPicker.module.css";

interface Props {
  onSend: (attachment: UploadedAttachment) => void;
  /** Active guild — its stickers are usable; every other guild's stickers are
   *  shown but locked. Clicking a locked sticker mounts a full-panel Nitro
   *  upsell overlay (matches Discord). */
  activeGuildId?: number | null;
}

type Focused =
  | { kind: "pack"; sticker: StickerEntry; packName: string }
  | { kind: "server"; sticker: ServerSticker; guild: Guild; locked: boolean };

function packAttachment(s: StickerEntry): UploadedAttachment {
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

function serverAttachment(s: ServerSticker): UploadedAttachment {
  return {
    file_url: s.asset_url,
    file_name: `${s.name}.${s.format_type}`,
    file_size: null,
    mime_type:
      s.format_type === "lottie"
        ? "application/json"
        : s.format_type === "gif"
          ? "image/gif"
          : "image/png",
    width: 160,
    height: 160,
    description: s.description ?? s.name,
  };
}

/**
 * Stickers tab — mirrors Discord:
 *
 * - Per-guild server stickers rendered first (active guild usable, others
 *   locked). Pack catalog stays below as the global library.
 * - Left rail: one icon per guild (with lock badge for non-active guilds)
 *   followed by the pack covers.
 * - Click a locked sticker → full-panel Nitro upsell overlay covers the
 *   sticker scroller until dismissed via X.
 * - Footer previews the focused sticker with its source server / pack.
 */
export default function StickerPanel({ onSend, activeGuildId = null }: Props) {
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [focused, setFocused] = useState<Focused | null>(null);
  /** When set, the panel renders the Nitro upsell overlay on top of the
   *  scroller. Cleared by the overlay's X button. */
  const [lockedUpsell, setLockedUpsell] = useState<{
    guild: Guild;
    sticker: ServerSticker;
  } | null>(null);

  const { packs, isLoading: packsLoading } = useStickerData();
  const { data: guilds } = useSWR<Guild[]>(GUILD_ENDPOINTS.list, fetcher);
  const guildList = useMemo(() => guilds ?? [], [guilds]);
  const { groups: serverGroups, isLoading: serverLoading } = useServerStickers(guildList);

  const sortedGroups = useMemo(() => {
    const populated = serverGroups.filter((g) => g.stickers.length > 0);
    populated.sort((a, b) => {
      if (a.guild.server_id === activeGuildId) return -1;
      if (b.guild.server_id === activeGuildId) return 1;
      return a.guild.name.localeCompare(b.guild.name);
    });
    return populated;
  }, [serverGroups, activeGuildId]);

  const sectionRefs = useRef<Record<string, HTMLElement | null>>({});

  const filteredPacks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return packs;
    return packs
      .map((p) => ({
        ...p,
        stickers: p.stickers.filter(
          (s) => s.name.toLowerCase().includes(q) || s.tags.toLowerCase().includes(q),
        ),
      }))
      .filter((p) => p.stickers.length > 0);
  }, [packs, query]);

  const filteredServerGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sortedGroups;
    return sortedGroups
      .map((g) => ({
        ...g,
        stickers: g.stickers.filter(
          (s) =>
            s.name.toLowerCase().includes(q) ||
            (s.tags ?? "").toLowerCase().includes(q),
        ),
      }))
      .filter((g) => g.stickers.length > 0);
  }, [sortedGroups, query]);

  function toggle(key: string) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function jump(key: string) {
    sectionRefs.current[key]?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function pickServer(sticker: ServerSticker, guild: Guild) {
    const locked = guild.server_id !== activeGuildId;
    if (locked) {
      setLockedUpsell({ guild, sticker });
      return;
    }
    onSend(serverAttachment(sticker));
  }

  function packCover(pack: StickerPackEntry): StickerEntry | undefined {
    return pack.stickers.find((s) => s.id === pack.cover_sticker_id) ?? pack.stickers[0];
  }

  const isLoading = packsLoading || serverLoading;

  return (
    <div className={styles.panel}>
      <div className={styles.searchRow}>
        <input
          className={styles.search}
          placeholder="Find the perfect sticker"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
        <SearchIcon width={16} height={16} className={styles.searchIcon} />
      </div>

      <div className={styles.stickerBody}>
        <nav className={styles.stickerRail} aria-label="Sticker packs">
          {sortedGroups.map((g) => {
            const isLocked = g.guild.server_id !== activeGuildId;
            return (
              <button
                key={`rail-server-${g.guild.server_id}`}
                type="button"
                className={styles.railIcon}
                title={g.guild.name}
                aria-label={g.guild.name}
                onClick={() => jump(serverSectionKey(g.guild.server_id))}
              >
                <span className={styles.stickerRailGuild}>
                  <GuildIcon name={g.guild.name} iconUrl={g.guild.icon_url} size={32} />
                  {isLocked && (
                    <span className={styles.stickerRailLock} aria-hidden="true">
                      <LockIcon width={10} height={10} />
                    </span>
                  )}
                </span>
              </button>
            );
          })}
          {sortedGroups.length > 0 && <span className={styles.emojiRailDivider} aria-hidden="true" />}
          {packs.map((pack) => {
            const c = packCover(pack);
            if (!c) return null;
            return (
              <button
                key={pack.id}
                type="button"
                className={styles.railIcon}
                title={pack.name}
                aria-label={pack.name}
                onClick={() => jump(pack.id)}
              >
                <StickerRenderer asset={c.asset} format={c.format} size={28} alt={pack.name} />
              </button>
            );
          })}
        </nav>

        <div className={styles.stickerMain}>
          <div className={styles.scroll}>
            {isLoading && filteredServerGroups.length === 0 && filteredPacks.length === 0 && (
              <p className={styles.empty}>Loading stickers…</p>
            )}
            {!isLoading &&
              filteredServerGroups.length === 0 &&
              filteredPacks.length === 0 && (
                <p className={styles.empty}>No stickers found.</p>
              )}

            {filteredServerGroups.map((group) => (
              <ServerStickerSection
                key={`server-${group.guild.server_id}`}
                ref={(el) => {
                  sectionRefs.current[serverSectionKey(group.guild.server_id)] = el;
                }}
                group={group}
                locked={group.guild.server_id !== activeGuildId}
                collapsed={collapsed.has(serverSectionKey(group.guild.server_id))}
                onToggle={() => toggle(serverSectionKey(group.guild.server_id))}
                onPick={(s) => pickServer(s, group.guild)}
                onFocus={(s) =>
                  setFocused({
                    kind: "server",
                    sticker: s,
                    guild: group.guild,
                    locked: group.guild.server_id !== activeGuildId,
                  })
                }
              />
            ))}

            {filteredPacks.map((pack) => {
              const c = packCover(pack);
              const isCollapsed = collapsed.has(pack.id);
              return (
                <section
                  key={pack.id}
                  ref={(el) => {
                    sectionRefs.current[pack.id] = el;
                  }}
                >
                  <button
                    type="button"
                    className={styles.packHeader}
                    onClick={() => toggle(pack.id)}
                    aria-expanded={!isCollapsed}
                  >
                    {c && (
                      <StickerRenderer
                        asset={c.asset}
                        format={c.format}
                        size={16}
                        alt={pack.name}
                        className={styles.packHeaderIcon}
                      />
                    )}
                    <span className={styles.packHeaderName}>{pack.name}</span>
                    <ChevronDownIcon
                      width={16}
                      height={16}
                      className={`${styles.packChevron} ${isCollapsed ? styles.packChevronUp : ""}`}
                    />
                  </button>
                  {!isCollapsed && (
                    <div className={styles.stickerGrid}>
                      {pack.stickers.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className={styles.stickerBtn}
                          title={s.name}
                          onClick={() => onSend(packAttachment(s))}
                          onMouseEnter={() =>
                            setFocused({ kind: "pack", sticker: s, packName: pack.name })
                          }
                          onFocus={() =>
                            setFocused({ kind: "pack", sticker: s, packName: pack.name })
                          }
                        >
                          <StickerRenderer
                            asset={s.asset}
                            format={s.format}
                            size={96}
                            alt={s.name}
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          {focused && <StickerFooter focused={focused} />}

          {lockedUpsell && (
            <NitroUpsellOverlay onClose={() => setLockedUpsell(null)} />
          )}
        </div>
      </div>
    </div>
  );
}

/* ─── Server section ──────────────────────────────────────────────────── */

interface ServerStickerSectionProps {
  group: GuildStickerGroup;
  locked: boolean;
  collapsed: boolean;
  onToggle: () => void;
  onPick: (sticker: ServerSticker) => void;
  onFocus: (sticker: ServerSticker) => void;
}

const ServerStickerSection = forwardRef<HTMLElement, ServerStickerSectionProps>(
  function ServerStickerSection(
    { group, locked, collapsed, onToggle, onPick, onFocus },
    ref,
  ) {
    return (
      <section ref={ref}>
        <button
          type="button"
          className={styles.packHeader}
          onClick={onToggle}
          aria-expanded={!collapsed}
        >
          <GuildIcon
            name={group.guild.name}
            iconUrl={group.guild.icon_url}
            size={16}
            className={styles.packHeaderIcon}
          />
          <span className={styles.packHeaderName}>{group.guild.name}</span>
          <ChevronDownIcon
            width={16}
            height={16}
            className={`${styles.packChevron} ${collapsed ? styles.packChevronUp : ""}`}
          />
        </button>
        {!collapsed && (
          <div className={styles.stickerGrid}>
            {group.stickers.map((s) => (
              <button
                key={s.sticker_id}
                type="button"
                className={`${styles.stickerBtn} ${locked ? styles.stickerBtnLocked : ""}`}
                title={s.name}
                onClick={() => onPick(s)}
                onMouseEnter={() => onFocus(s)}
                onFocus={() => onFocus(s)}
              >
                <Image
                  src={s.asset_url}
                  alt={s.description ?? s.name}
                  width={96}
                  height={96}
                  unoptimized={s.format_type !== "png"}
                  className={styles.serverStickerImg}
                />
              </button>
            ))}
          </div>
        )}
      </section>
    );
  },
);

/* ─── Footer ──────────────────────────────────────────────────────────── */

function StickerFooter({ focused }: { focused: Focused }) {
  if (focused.kind === "pack") {
    return (
      <div className={styles.stickerFooter}>
        <StickerRenderer
          asset={focused.sticker.asset}
          format={focused.sticker.format}
          size={28}
          alt={focused.sticker.name}
        />
        <div className={styles.stickerFooterMeta}>
          <span className={styles.stickerFooterName}>{focused.sticker.name}</span>
          <span className={styles.stickerFooterPack}>
            from <strong>{focused.packName}</strong>
          </span>
        </div>
      </div>
    );
  }
  const { sticker, guild } = focused;
  return (
    <div className={styles.stickerFooter}>
      <Image
        src={sticker.asset_url}
        alt={sticker.description ?? sticker.name}
        width={28}
        height={28}
        unoptimized={sticker.format_type !== "png"}
        className={styles.serverStickerFooterImg}
      />
      <div className={styles.stickerFooterMeta}>
        <span className={styles.stickerFooterName}>{sticker.name}</span>
        <span className={styles.stickerFooterPack}>
          from <strong>{guild.name}</strong>
        </span>
      </div>
      <span className={styles.stickerFooterGuildIcon} aria-hidden="true">
        <GuildIcon name={guild.name} iconUrl={guild.icon_url} size={24} />
      </span>
    </div>
  );
}

/* ─── Nitro upsell overlay (mirrors Discord image #59) ────────────────── */

function NitroUpsellOverlay({ onClose }: { onClose: () => void }) {
  return (
    <div
      className={styles.nitroUpsell}
      role="dialog"
      aria-label="You can't use this sticker right now"
    >
      <button
        type="button"
        className={styles.nitroUpsellClose}
        onClick={onClose}
        aria-label="Close"
      >
        <CloseIcon width={20} height={20} />
      </button>
      <div className={styles.nitroUpsellArt} aria-hidden="true">
        <LockIcon width={48} height={48} />
      </div>
      <div className={styles.nitroUpsellTitle}>
        You can&apos;t use this sticker right now
      </div>
      <div className={styles.nitroUpsellSubtitle}>
        Lift off with <strong>Discord Nitro</strong> to use custom stickers on any
        server.
      </div>
      <button type="button" className={styles.nitroUpsellBtn} disabled>
        Subscribe
      </button>
    </div>
  );
}

/** Stable key + ref bucket id for a guild's sticker section. */
function serverSectionKey(serverId: number): string {
  return `server-stickers-${serverId}`;
}
