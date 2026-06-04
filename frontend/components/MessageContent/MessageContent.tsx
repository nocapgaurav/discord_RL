"use client";

import React, { useMemo, useState } from "react";
import Image from "next/image";
import useSWR from "swr";
import Twemoji from "@/components/Twemoji";
import { EMOJI_REGEX } from "@/lib/twemoji";
import { useEmojiData } from "@/lib/useEmojiData";
import { fetcher } from "@/lib/fetcher";
import { useUserSettings } from "@/lib/useUserSettings";
import { GUILD_ENDPOINTS, ROLE_ENDPOINTS } from "@/api/endpoints";
import { roleColorHex } from "@/lib/roleColor";
import { INVITE_RE } from "@/lib/invite";
import type { GuildMember, Role } from "@/lib/discord";
import type { ServerEmoji } from "@/lib/useServerEmojis";
import styles from "./MessageContent.module.css";

/** Resolved custom-emoji shape for rendering a `<:name:id>` token as an image. */
interface CustomEmoji {
  name: string;
  image_url: string;
  animated: boolean;
}

// Invite-URL matcher for inline rendering — same shape as `lib/invite.ts`'s
// detector. A fresh, non-global RegExp so `String.match` (used by the inline
// tokenizer) returns the match index correctly.
const INVITE_LINK_RE = new RegExp(INVITE_RE.source, "i");

/** Minimal role shape needed to render a `<@&id>` mention pill. */
export interface MentionRole {
  name: string;
  /** Integer colour; `0` = "no colour". Convert with `lib/roleColor`. */
  color: number;
  /** The role's id — lets a clicked role pill open the role-members popout. */
  role_id?: number;
}

/** Minimal user shape needed to render a `<@id>` mention chip. The extra
 *  fields (beyond `name`) let a clicked mention open the user-profile popout. */
export interface MentionUser {
  name: string;
  user_id?: number;
  username?: string;
  display_name?: string | null;
  avatar_url?: string | null;
  banner_color?: string | null;
  status?: string;
}

interface Props {
  content: string;
  /** Larger emoji when the message is only emoji (Discord "jumbo" behavior). */
  jumbo?: boolean;
  /**
   * Guild id used to resolve `<@&roleId>` mentions when no `roleMap` is passed.
   * A single SWR call per guild (deduped across all messages on the page) loads
   * the guild's roles. Prefer passing `roleMap` to avoid the lookup entirely.
   */
  serverId?: number;
  /** Pre-resolved role lookup; takes precedence over the `serverId` SWR fetch. */
  roleMap?: Map<number, MentionRole>;
  /** Pre-resolved user lookup for `<@userId>` mentions. */
  userMap?: Map<number, MentionUser>;
  /** Open the user-profile popout when a `<@userId>` mention chip is clicked. */
  onMentionClick?: (rect: DOMRect, user: MentionUser) => void;
  /** Open the role-members popout when a `<@&roleId>` mention pill is clicked. */
  onRoleClick?: (rect: DOMRect, role: MentionRole) => void;
  /** Compact ("IRC-style") chat display — renders the content inline so it
   *  flows on the same line as the inline timestamp + author. */
  compact?: boolean;
}

// Module-level handle to the slug→char map for the current render pass. Set in
// the component body before rendering (render is synchronous, single-threaded).
let slugMap: Map<string, string> = new Map();
// Same single-pass pattern for mention lookups — set before each render.
let roleLookup: Map<number, MentionRole> = new Map();
let userLookup: Map<number, MentionUser> = new Map();
// Click handler for `<@userId>` mention chips — set per render like the
// lookups above. Null when the consumer didn't pass `onMentionClick`.
let mentionClick: ((rect: DOMRect, user: MentionUser) => void) | null = null;
// Click handler for `<@&roleId>` role pills — set per render. Null when the
// consumer didn't pass `onRoleClick`.
let roleClick: ((rect: DOMRect, role: MentionRole) => void) | null = null;
// Custom-emoji lookup (emoji_id → image) for `<:name:id>` tokens — set per
// render like the lookups above.
let emojiLookup: Map<number, CustomEmoji> = new Map();

/**
 * Renders Discord-flavored markdown: code blocks, inline code, bold, underline,
 * strikethrough, italic, spoilers, blockquotes, links, and Twemoji emoji.
 * Builds React nodes directly (no dangerouslySetInnerHTML).
 */
export default function MessageContent({ content, jumbo, serverId, roleMap, userMap, onMentionClick, onRoleClick, compact }: Props) {
  const { bySlug } = useEmojiData();
  // Fetch guild roles only when we need them: a role mention is present, no
  // explicit roleMap was supplied, and we have a guild to query. SWR dedupes
  // this key across every MessageContent on the page → one request per guild.
  // Fetch lookups only when needed: a matching token is present, no explicit
  // map was supplied, and we have a real guild (serverId 0 is a DM). Each SWR
  // key is deduped across every MessageContent on the page → one fetch/guild.
  const roleKey =
    !roleMap && serverId !== undefined && serverId !== 0 && /<@&\d+>/.test(content)
      ? ROLE_ENDPOINTS.list(serverId)
      : null;
  const { data: fetchedRoles } = useSWR<Role[]>(roleKey, fetcher);
  const userKey =
    !userMap && serverId !== undefined && serverId !== 0 && /<@\d+>/.test(content)
      ? GUILD_ENDPOINTS.members(serverId)
      : null;
  const { data: fetchedMembers } = useSWR<GuildMember[]>(userKey, fetcher);
  // Custom emoji: fetch the guild's emoji list only when a `<:name:id>` token
  // is present. Deduped per guild across every MessageContent on the page.
  const emojiKey =
    serverId !== undefined && serverId !== 0 && /<a?:\w+:\d+>/.test(content)
      ? GUILD_ENDPOINTS.emojis(serverId)
      : null;
  const { data: fetchedEmojis } = useSWR<ServerEmoji[]>(emojiKey, fetcher);
  const resolvedRoleMap = useMemo<Map<number, MentionRole>>(() => {
    if (roleMap) return roleMap;
    const map = new Map<number, MentionRole>();
    for (const r of fetchedRoles ?? []) {
      map.set(r.role_id, { name: r.name, color: r.color, role_id: r.role_id });
    }
    return map;
  }, [roleMap, fetchedRoles]);
  const resolvedUserMap = useMemo<Map<number, MentionUser>>(() => {
    if (userMap) return userMap;
    const map = new Map<number, MentionUser>();
    for (const m of fetchedMembers ?? []) {
      map.set(m.user_id, {
        name: m.nickname ?? m.display_name ?? m.username ?? "user",
        user_id: m.user_id,
        username: m.username ?? undefined,
        display_name: m.display_name,
        avatar_url: m.avatar_url ?? m.user_avatar_url,
        status: m.status ?? undefined,
      });
    }
    return map;
  }, [userMap, fetchedMembers]);

  const resolvedEmojiMap = useMemo<Map<number, CustomEmoji>>(() => {
    const map = new Map<number, CustomEmoji>();
    for (const e of fetchedEmojis ?? []) {
      map.set(e.emoji_id, {
        name: e.name,
        image_url: e.image_url,
        animated: e.is_animated === 1,
      });
    }
    return map;
  }, [fetchedEmojis]);

  slugMap = bySlug;
  roleLookup = resolvedRoleMap;
  userLookup = resolvedUserMap;
  emojiLookup = resolvedEmojiMap;
  mentionClick = onMentionClick ?? null;
  roleClick = onRoleClick ?? null;
  const blocks = splitBlocks(content);
  return (
    <div className={`${styles.content} ${compact ? styles.contentInline : ""}`}>
      {blocks.map((b, i) =>
        b.type === "code" ? (
          <pre key={i} className={styles.codeBlock}>
            <code>{b.value}</code>
          </pre>
        ) : b.type === "quote" ? (
          <blockquote key={i} className={styles.quote}>
            {renderInline(b.value, jumbo)}
          </blockquote>
        ) : (
          <span key={i} className={styles.line}>
            {renderInline(b.value, jumbo)}
          </span>
        ),
      )}
    </div>
  );
}

type Block = { type: "text" | "code" | "quote"; value: string };

function splitBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  const fence = /```(?:[\w+-]*\n)?([\s\S]*?)```/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = fence.exec(text)) !== null) {
    if (m.index > last) pushText(blocks, text.slice(last, m.index));
    blocks.push({ type: "code", value: m[1].replace(/\n$/, "") });
    last = m.index + m[0].length;
  }
  if (last < text.length) pushText(blocks, text.slice(last));
  return blocks;
}

// Split a non-code region into lines, grouping `> ` blockquote lines.
function pushText(blocks: Block[], text: string) {
  for (const line of text.split("\n")) {
    const quote = line.match(/^>\s?(.*)$/);
    if (quote) blocks.push({ type: "quote", value: quote[1] });
    else blocks.push({ type: "text", value: line });
  }
}

interface Rule {
  re: RegExp;
  render: (m: RegExpMatchArray, key: number, jumbo?: boolean) => React.ReactNode;
}

const RULES: Rule[] = [
  // Backslash escape — render the escaped formatter char literally (highest priority).
  { re: /\\([*_~`|\\:>[\]()])/, render: (m, k) => <React.Fragment key={k}>{m[1]}</React.Fragment> },
  { re: /`([^`\n]+?)`/, render: (m, k) => <code key={k} className={styles.inlineCode}>{m[1]}</code> },
  { re: /\*\*([\s\S]+?)\*\*/, render: (m, k, j) => <strong key={k}>{renderInline(m[1], j)}</strong> },
  { re: /__([\s\S]+?)__/, render: (m, k, j) => <u key={k}>{renderInline(m[1], j)}</u> },
  { re: /~~([\s\S]+?)~~/, render: (m, k, j) => <s key={k}>{renderInline(m[1], j)}</s> },
  { re: /\|\|([\s\S]+?)\|\|/, render: (m, k, j) => <Spoiler key={k}>{renderInline(m[1], j)}</Spoiler> },
  { re: /(?<![\w*])\*([^*\n]+?)\*(?![\w*])/, render: (m, k, j) => <em key={k}>{renderInline(m[1], j)}</em> },
  { re: /(?<![\w_])_([^_\n]+?)_(?![\w_])/, render: (m, k, j) => <em key={k}>{renderInline(m[1], j)}</em> },
  // Invite URL → inert link-coloured text (NOT a real anchor). The actionable
  // element is the invite-embed card rendered below the message; the URL itself
  // must never navigate off-app to a real `discord.gg` host. Must precede the
  // generic autolink rules below so invite URLs are caught first.
  {
    re: INVITE_LINK_RE,
    render: (m, k) => (
      <span key={k} className={styles.inviteLink}>
        {m[0]}
      </span>
    ),
  },
  {
    // Markdown link [text](url) — rendered link-styled but NON-clickable
    // (disabled, cursor:not-allowed). Seed data links don't navigate anywhere.
    re: /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/,
    render: (m, k) => (
      <span key={k} className={styles.linkDisabled} title={m[2]}>
        {m[1]}
      </span>
    ),
  },
  {
    // Bare URL — same: link-styled, disabled, not clickable.
    re: /(https?:\/\/[^\s<]+)/,
    render: (m, k) => (
      <span key={k} className={styles.linkDisabled} title={m[1]}>
        {m[1]}
      </span>
    ),
  },
  // <:name:id> / <a:name:id> → custom (uploaded) server emoji image. Resolves
  // the id against the guild's emoji list; falls back to the `:name:` shortcode
  // text when unresolved (e.g. a DM, or the emoji was deleted).
  {
    re: /<(a?):(\w+):(\d+)>/,
    render: (m, k, j) => {
      const found = emojiLookup.get(Number(m[3]));
      const name = found?.name ?? m[2];
      if (!found) return <React.Fragment key={k}>{`:${name}:`}</React.Fragment>;
      const size = j ? 48 : 22;
      return (
        <Image
          key={k}
          src={found.image_url}
          alt={`:${name}:`}
          width={size}
          height={size}
          unoptimized={found.animated}
          className={styles.customEmoji}
        />
      );
    },
  },
  // :shortcode: → emoji image when known, else left as literal text.
  {
    re: /:([a-z0-9_+-]+):/,
    render: (m, k, j) => {
      const char = slugMap.get(m[1]);
      return char ? <Twemoji key={k} char={char} size={j ? 48 : 22} /> : <React.Fragment key={k}>{m[0]}</React.Fragment>;
    },
  },
  // <@&ROLEID> → role mention pill, tinted by the role's colour. The raw token
  // must never reach the user — fall back to a generic "@role" label when the
  // role isn't in the lookup yet.
  {
    re: /<@&(\d+)>/,
    render: (m, k) => {
      const role = roleLookup.get(Number(m[1]));
      const hex = role ? roleColorHex(role.color) : null;
      // The role colour is genuinely dynamic (per-role), so it is the one
      // legitimate inline-style use here — fed through a CSS custom property.
      const style = hex
        ? ({ "--role-mention-color": hex } as React.CSSProperties)
        : undefined;
      // Clickable when we have a resolved role (with an id) and a handler →
      // opens the role-members popout. Otherwise a plain (inert) pill.
      if (roleClick && role?.role_id !== undefined) {
        const handler = roleClick;
        const r = role;
        return (
          <span
            key={k}
            className={`${styles.roleMention} ${styles.roleMentionClickable}`}
            style={style}
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              handler(e.currentTarget.getBoundingClientRect(), r);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handler(e.currentTarget.getBoundingClientRect(), r);
              }
            }}
          >
            @{role.name}
          </span>
        );
      }
      return (
        <span key={k} className={styles.roleMention} style={style}>
          @{role?.name ?? "role"}
        </span>
      );
    },
  },
  // <@USERID> → user mention chip. Reuses the @username chip style; resolves the
  // display name from the lookup when available, else a generic "@user".
  {
    re: /<@(\d+)>/,
    render: (m, k) => {
      const user = userLookup.get(Number(m[1]));
      // Clickable when we have both a resolved user (with an id) and a handler.
      if (mentionClick && user?.user_id !== undefined) {
        const handler = mentionClick;
        const u = user;
        return (
          <span
            key={k}
            className={`${styles.mention} ${styles.mentionClickable}`}
            role="button"
            tabIndex={0}
            onClick={(e) => {
              e.stopPropagation();
              handler(e.currentTarget.getBoundingClientRect(), u);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                handler(e.currentTarget.getBoundingClientRect(), u);
              }
            }}
          >
            @{user.name}
          </span>
        );
      }
      // Resolved but non-clickable (no handler) → plain mention chip.
      if (user?.name) {
        return (
          <span key={k} className={styles.mention}>
            @{user.name}
          </span>
        );
      }
      // Unresolved id (e.g. a DM where no member lookup is available) → render
      // as plain, non-highlighted text. A fake "@user" chip wrongly implies a
      // real member named "user" was tagged.
      return <span key={k}>@Unknown</span>;
    },
  },
  // @everyone / @here → mention chip carrying the literal token text.
  {
    re: /@(everyone|here)\b/,
    render: (m, k) => (
      <span key={k} className={styles.mention}>
        @{m[1]}
      </span>
    ),
  },
  // NOTE: a bare typed "@word" is NOT turned into a mention chip. Real mentions
  // always arrive encoded as `<@id>` (or `<@&roleId>`) tokens from the API; raw
  // "@username" text is just text the user typed and must render verbatim —
  // otherwise unrelated words like "@user" get highlighted as if a real member
  // named "user" was tagged.
];

let keyCounter = 0;

function renderInline(text: string, jumbo?: boolean): React.ReactNode[] {
  if (!text) return [];
  // Find the earliest-matching rule (ties resolved by rule order).
  let best: { rule: Rule; m: RegExpMatchArray } | null = null;
  for (const rule of RULES) {
    const m = text.match(rule.re);
    if (m && m.index !== undefined && (best === null || m.index < best.m.index!)) {
      best = { rule, m };
    }
  }
  if (!best) return renderText(text, jumbo);
  const { m, rule } = best;
  const start = m.index!;
  const nodes: React.ReactNode[] = [];
  if (start > 0) nodes.push(...renderText(text.slice(0, start), jumbo));
  nodes.push(rule.render(m, keyCounter++, jumbo));
  nodes.push(...renderInline(text.slice(start + m[0].length), jumbo));
  return nodes;
}

// Leaf: swap unicode emoji for Twemoji images, keep the rest as text.
function renderText(text: string, jumbo?: boolean): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  EMOJI_REGEX.lastIndex = 0;
  while ((m = EMOJI_REGEX.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(<Twemoji key={keyCounter++} char={m[0]} size={jumbo ? 48 : 22} />);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function Spoiler({ children }: { children: React.ReactNode }) {
  const { settings } = useUserSettings();
  const [clicked, setClicked] = useState(false);
  // "Show spoiler content: Always" auto-reveals; "On click" / "Only in
  // moderated servers" keep the click-to-reveal behaviour (we can't determine
  // server moderation status in a single-user clone, so it mirrors On click).
  const revealed = clicked || settings.spoiler_reveal_mode === "always";
  return (
    <span
      className={`${styles.spoiler} ${revealed ? styles.spoilerRevealed : ""}`}
      onClick={() => setClicked(true)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter") setClicked(true);
      }}
    >
      {children}
    </span>
  );
}
