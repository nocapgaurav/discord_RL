"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { fetcher } from "@/lib/fetcher";
import { GUILD_ENDPOINTS } from "@/api/endpoints";
import type { Channel, Guild } from "@/lib/discord";
import { useUnreadChannels } from "@/lib/unread";

/**
 * Global Discord-style navigation keyboard shortcuts (the Settings → Keybinds
 * "Navigation" group). Mounted once high in the app chrome (AppView).
 *
 * Implemented binds:
 *   ⌘⌥↑ / ⌘⌥↓   Navigate between servers (cycles the server rail; ↓ past the
 *                last server wraps to DMs, ↑ before the first wraps to DMs)
 *   ⌥↑  / ⌥↓    Navigate between (text) channels in the current server
 *   ⌥⇧↑ / ⌥⇧↓   Navigate between unread channels in the current server
 *   ⌘[  / ⌘]    Browser-style back / forward in page history
 *   ⌘⌥→         Toggle between the last visited server and DMs
 *
 * Cmd+K (Toggle QuickSwitcher) is owned by QuickSwitcherProvider. Mentions-nav,
 * "navigate to current call", and "create/join a server" are intentionally not
 * implemented — this single-user clone has no mention-count, no active-call,
 * and no standalone create-server flow to drive them.
 *
 * All binds use modifier combos, so they never collide with text entry; we
 * still bail while a modal dialog is open so it keeps the keyboard.
 */

const LAST_SERVER_KEY = "discord-last-server-id";

/** Channel types that are navigable as a "channel" (skip categories/voice). */
const TEXT_NAV_TYPES = new Set(["text", "announcement", "forum", "media"]);

function isModalOpen(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null;
}

/** True when the user is typing (composer, search box, settings input, IME
 *  composition). Navigation shortcuts must yield so ⌥↑/↓, ⌘[ etc. don't steal
 *  keystrokes mid-edit. */
function isTextEntryActive(e: KeyboardEvent): boolean {
  if (e.isComposing) return true;
  const el = (e.target as HTMLElement | null) ?? (document.activeElement as HTMLElement | null);
  if (!el) return false;
  const tag = el.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (el.isContentEditable) return true;
  if (el.getAttribute?.("role") === "textbox") return true;
  return false;
}

interface NavState {
  serverId: number | null;
  channelId: number | null;
}

export function useNavigationShortcuts({ serverId, channelId }: NavState): void {
  const router = useRouter();

  // Live data the binds operate on. Guilds are always fetched; channels only
  // for the active server. Both share the same SWR keys as the rail/sidebar,
  // so no extra network cost.
  const { data: guilds } = useSWR<Guild[]>(GUILD_ENDPOINTS.list, fetcher);
  const { data: channels } = useSWR<Channel[]>(
    serverId != null ? GUILD_ENDPOINTS.channels(serverId) : null,
    fetcher,
  );
  const unreadChannels = useUnreadChannels();

  // Persist the last visited server so ⌘⌥→ can toggle back to it from DMs.
  useEffect(() => {
    if (serverId != null && typeof window !== "undefined") {
      window.localStorage.setItem(LAST_SERVER_KEY, String(serverId));
    }
  }, [serverId]);

  // Keep the latest values in a ref so the single keydown listener (installed
  // once) always reads current data without re-binding on every navigation.
  const stateRef = useRef({ serverId, channelId, guilds, channels, unreadChannels });
  stateRef.current = { serverId, channelId, guilds, channels, unreadChannels };

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (isModalOpen()) return;
      // Don't hijack keystrokes while the user is typing (composer, search,
      // settings inputs, IME composition).
      if (isTextEntryActive(e)) return;
      const { serverId, channelId, guilds, channels, unreadChannels } = stateRef.current;

      // ── Page history: ⌘[ (back) / ⌘] (forward) ──────────────────────────
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
        if (e.key === "[") {
          e.preventDefault();
          router.back();
          return;
        }
        if (e.key === "]") {
          e.preventDefault();
          router.forward();
          return;
        }
      }

      // ── Toggle last server ↔ DMs: ⌘⌥→ ───────────────────────────────────
      if ((e.metaKey || e.ctrlKey) && e.altKey && !e.shiftKey && e.key === "ArrowRight") {
        e.preventDefault();
        if (serverId != null) {
          router.push("/channels/@me");
        } else {
          const last =
            typeof window !== "undefined"
              ? Number(window.localStorage.getItem(LAST_SERVER_KEY))
              : NaN;
          const target =
            Number.isFinite(last) && last > 0 ? last : guilds?.[0]?.server_id;
          if (target != null) router.push(`/channels/${target}`);
        }
        return;
      }

      // Remaining binds are ↑/↓ only.
      const isUp = e.key === "ArrowUp";
      const isDown = e.key === "ArrowDown";
      if (!isUp && !isDown) return;
      const dir = isDown ? 1 : -1;

      // ── Navigate between servers: ⌘⌥↑/↓ ─────────────────────────────────
      // DMs (serverId === null) sit at the start of the ring; cycling past the
      // ends wraps through DMs, matching Discord's rail-with-home behaviour.
      if ((e.metaKey || e.ctrlKey) && e.altKey && !e.shiftKey) {
        if (!guilds || guilds.length === 0) return;
        e.preventDefault();
        const ring: (number | null)[] = [null, ...guilds.map((g) => g.server_id)];
        const idx = ring.indexOf(serverId);
        const start = idx < 0 ? 0 : idx;
        const next = ring[(start + dir + ring.length) % ring.length];
        router.push(next == null ? "/channels/@me" : `/channels/${next}`);
        return;
      }

      // ── Navigate between channels: ⌥↑/↓ (no Cmd, no Shift) ───────────────
      if (e.altKey && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
        const nav = navigableChannels(channels);
        if (serverId == null || nav.length === 0) return;
        e.preventDefault();
        const next = stepChannel(nav, channelId, dir);
        if (next != null) router.push(`/channels/${serverId}/${next}`);
        return;
      }

      // ── Navigate between unread channels: ⌥⇧↑/↓ ─────────────────────────
      if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey) {
        const nav = navigableChannels(channels).filter((c) =>
          unreadChannels.has(c.channel_id),
        );
        if (serverId == null || nav.length === 0) return;
        e.preventDefault();
        const next = stepChannel(nav, channelId, dir);
        if (next != null) router.push(`/channels/${serverId}/${next}`);
        return;
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [router]);
}

/** Text-like channels in display order (position, then id) — the set ↑/↓ walks. */
function navigableChannels(channels: Channel[] | undefined): Channel[] {
  if (!channels) return [];
  return channels
    .filter((c) => TEXT_NAV_TYPES.has(c.type))
    .sort((a, b) => a.position - b.position || a.channel_id - b.channel_id);
}

/** Step one channel up/down from `current`, wrapping at the ends. With nothing
 *  selected, ↓ lands on the first and ↑ on the last. */
function stepChannel(
  nav: Channel[],
  current: number | null,
  dir: 1 | -1,
): number | null {
  if (nav.length === 0) return null;
  const idx = nav.findIndex((c) => c.channel_id === current);
  if (idx < 0) return dir === 1 ? nav[0].channel_id : nav[nav.length - 1].channel_id;
  const next = (idx + dir + nav.length) % nav.length;
  return nav[next].channel_id;
}
