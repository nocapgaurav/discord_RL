import { redirect } from "next/navigation";
import AppView from "@/views/AppView/AppView";
import DMChatView from "@/views/DMChatView/DMChatView";
import ServerView from "@/views/ServerView/ServerView";

interface Params {
  params: Promise<{ slug: string; channelId: string }>;
}

export default async function ServerChannelPage({ params }: Params) {
  const { slug: rawSlug, channelId } = await params;
  const slug = decodeURIComponent(rawSlug);
  const parsedChannelId = Number(decodeURIComponent(channelId));

  // Malformed URL (non-numeric channel, e.g. `/channels/1007/jh`) → fall back
  // to the Friends home rather than showing a 404 page.
  if (!Number.isFinite(parsedChannelId)) {
    redirect("/channels/@me");
  }

  if (slug === "@me") {
    return (
      <AppView>
        <DMChatView channelId={parsedChannelId} />
      </AppView>
    );
  }

  const serverId = Number(slug);
  if (!Number.isFinite(serverId)) {
    redirect("/channels/@me");
  }

  return (
    <AppView>
      <ServerView serverId={serverId} channelId={parsedChannelId} />
    </AppView>
  );
}
