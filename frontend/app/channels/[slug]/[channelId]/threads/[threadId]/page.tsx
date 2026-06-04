import { redirect } from "next/navigation";
import AppView from "@/views/AppView/AppView";
import ServerView from "@/views/ServerView/ServerView";

interface Params {
  params: Promise<{ slug: string; channelId: string; threadId: string }>;
}

export default async function ServerThreadPanelPage({ params }: Params) {
  const { slug, channelId, threadId } = await params;
  const serverId = Number(decodeURIComponent(slug));
  const parsedChannelId = Number(decodeURIComponent(channelId));
  const parsedThreadId = Number(decodeURIComponent(threadId));

  // Malformed URL → fall back to the Friends home instead of a 404 page.
  if (
    !Number.isFinite(serverId) ||
    !Number.isFinite(parsedChannelId) ||
    !Number.isFinite(parsedThreadId)
  ) {
    redirect("/channels/@me");
  }

  return (
    <AppView>
      <ServerView serverId={serverId} channelId={parsedChannelId} threadId={parsedThreadId} />
    </AppView>
  );
}
