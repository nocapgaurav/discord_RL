import { Suspense } from "react";
import { redirect } from "next/navigation";
import AppView from "@/views/AppView/AppView";
import FriendsView from "@/views/FriendsView/FriendsView";
import ServerView from "@/views/ServerView/ServerView";

interface Params {
  params: Promise<{ slug: string }>;
}

export default async function ChannelPage({ params }: Params) {
  const { slug: rawSlug } = await params;
  const slug = decodeURIComponent(rawSlug);

  // @me = Friends/DMs page
  if (slug === "@me") {
    return (
      <AppView>
        {/* FriendsView reads `useSearchParams()` (?tab=pending from the Inbox's
            View-Friend-Requests button) — Next.js 15 requires a Suspense
            boundary above any client component that does. */}
        <Suspense fallback={null}>
          <FriendsView />
        </Suspense>
      </AppView>
    );
  }

  // Numeric slug = a server with no channel selected — ServerView auto-selects
  // the first text channel.
  const serverId = Number(slug);
  if (Number.isFinite(serverId)) {
    return (
      <AppView>
        <ServerView serverId={serverId} channelId={null} />
      </AppView>
    );
  }

  // Unknown / malformed slug (e.g. `/channels/abc`) → fall back to the Friends
  // home rather than rendering a dead-end page.
  redirect("/channels/@me");
}
