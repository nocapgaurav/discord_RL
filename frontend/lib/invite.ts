/**
 * Invite-link detection for message content. A message whose text contains an
 * invite URL renders an invite-embed card (server icon, name, member counts,
 * Join / Go to Server) below the body — like Discord.
 *
 * Accepts both the app's own `/invite/<code>` links and the canonical
 * `discord.gg/<code>` shape (what the invite modal's Copy field can produce),
 * with or without an `https://` scheme.
 */

import { mutationFetcher, fetcher } from "@/lib/fetcher";
import {
  GUILD_ENDPOINTS,
  INVITE_ENDPOINTS,
  DM_CHANNEL_ENDPOINTS,
  MESSAGE_ENDPOINTS,
} from "@/api/endpoints";
import type { Channel } from "@/lib/discord";

// `<code>` is base62 + hyphen (matches the backend's _INVITE_CODE_ALPHABET).
// Exported (un-anchored, no global flag) so MessageContent can reuse the exact
// same shape to render invite URLs as inert text instead of live anchors.
export const INVITE_RE =
  /(?:https?:\/\/)?(?:[\w.-]+)?\/invite\/([A-Za-z0-9-]+)|(?:https?:\/\/)?discord\.gg\/([A-Za-z0-9-]+)/i;

/** First invite code found in `content`, or null. */
export function parseInviteCode(content: string | null | undefined): string | null {
  if (!content) return null;
  const m = content.match(INVITE_RE);
  if (!m) return null;
  return m[1] ?? m[2] ?? null;
}

/**
 * Picks the guild channel an invite should drop recipients into — the first
 * text channel by position (Discord's default-channel rule), falling back to
 * the lowest-positioned channel of any joinable kind if the server has no
 * plain text channel.
 */
function pickInviteTargetChannel(channels: Channel[]): Channel | null {
  const ordered = [...channels].sort((a, b) => a.position - b.position);
  return ordered.find((c) => c.type === "text") ?? ordered[0] ?? null;
}

/**
 * Result of {@link inviteUserToGuild}: the DM channel the invite message landed
 * in (for navigation) and the generated invite code.
 */
export interface InviteToGuildResult {
  dmChannelId: number;
  code: string;
}

/**
 * "Invite to Server" flow from a user profile / popout: create an invite for
 * `guildId`, open (or reuse) the DM with `userId`, and post the invite link as
 * a message — which renders as an invite-embed card in the recipient's DM.
 *
 * Mirrors what Discord does when you pick a server from a user's
 * "Invite to Server" submenu. The caller is responsible for revalidating the
 * DM channel list and navigating to `dmChannelId`.
 */
export async function inviteUserToGuild(
  guildId: number,
  userId: number,
): Promise<InviteToGuildResult> {
  const channels = await fetcher<Channel[]>(GUILD_ENDPOINTS.channels(guildId));
  const target = pickInviteTargetChannel(channels);
  if (!target) {
    throw new Error("Server has no channel an invite can point at.");
  }

  const invite = await mutationFetcher<{ code: string }>(
    INVITE_ENDPOINTS.create(guildId),
    { method: "POST", body: { channel_id: target.channel_id } },
  );

  const dm = await mutationFetcher<{ channel_id: number }>(DM_CHANNEL_ENDPOINTS.create, {
    method: "POST",
    body: { recipient_id: userId },
  });

  // Post the app's own `/invite/<code>` form (not a real `discord.gg` host) so
  // the link stays in-app — MessageContent renders it as inert text and the
  // embed card is the actionable element.
  await mutationFetcher(MESSAGE_ENDPOINTS.create(dm.channel_id), {
    method: "POST",
    body: { content: `/invite/${invite.code}` },
  });

  return { dmChannelId: dm.channel_id, code: invite.code };
}
