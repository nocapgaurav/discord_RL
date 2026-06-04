import { HashtagIcon, VolumeIcon, ForumIcon } from "@/components/icons";
import { VOICE_TYPES, FORUM_TYPES } from "@/lib/discord";

/** Map a channel type to its sidebar / browser icon component.
 *  Voice/stage → speaker, forum/media → forum, everything else → hashtag. */
export function channelIcon(type: string) {
  if (VOICE_TYPES.has(type)) return VolumeIcon;
  if (FORUM_TYPES.has(type)) return ForumIcon;
  return HashtagIcon;
}
