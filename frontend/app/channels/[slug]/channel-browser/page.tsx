import AppView from "@/views/AppView/AppView";
import ChannelBrowserView from "@/views/ChannelBrowserView/ChannelBrowserView";

interface Params {
  params: Promise<{ slug: string }>;
}

export default async function ChannelBrowserPage({ params }: Params) {
  const { slug: rawSlug } = await params;
  const serverId = Number(decodeURIComponent(rawSlug));

  return (
    <AppView>
      {Number.isFinite(serverId) ? (
        <ChannelBrowserView serverId={serverId} />
      ) : null}
    </AppView>
  );
}
