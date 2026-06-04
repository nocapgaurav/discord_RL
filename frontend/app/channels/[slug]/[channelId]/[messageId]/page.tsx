import { notFound } from "next/navigation";
import AppView from "@/views/AppView/AppView";
import DMChatView from "@/views/DMChatView/DMChatView";
import ServerView from "@/views/ServerView/ServerView";

interface Params {
  params: Promise<{ slug: string; channelId: string; messageId: string }>;
}

/**
 * Deep link to a specific message — `/channels/<guildId>/<channelId>/<messageId>`.
 * Renders the normal channel view but tells it to load the feed AROUND the
 * target message and scroll/flash it (jump-to-message). Mirrors the
 * `[channelId]/page.tsx` wrapper with an extra `messageId` segment.
 */
export default async function ChannelMessagePage({ params }: Params) {
  const { slug: rawSlug, channelId, messageId } = await params;
  const slug = decodeURIComponent(rawSlug);
  const parsedChannelId = Number(decodeURIComponent(channelId));
  const parsedMessageId = Number(decodeURIComponent(messageId));

  if (!Number.isFinite(parsedChannelId) || !Number.isFinite(parsedMessageId)) {
    notFound();
  }

  if (slug === "@me") {
    // DM deep-link — load the feed around the target message and jump to it,
    // mirroring the guild-channel deep-link below.
    return (
      <AppView>
        <DMChatView channelId={parsedChannelId} targetMessageId={parsedMessageId} />
      </AppView>
    );
  }

  const serverId = Number(slug);
  if (!Number.isFinite(serverId)) {
    notFound();
  }

  return (
    <AppView>
      <ServerView
        serverId={serverId}
        channelId={parsedChannelId}
        targetMessageId={parsedMessageId}
      />
    </AppView>
  );
}
