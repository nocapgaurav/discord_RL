/** Result-row types for the Quick Switcher — mirrors the backend
 *  `QuickSwitcherResult` (app/services/quick_switcher_service.py) field-for-field. */

export type QuickSwitcherResultType =
  | "text_channel"
  | "voice_channel"
  | "group_dm"
  | "user"
  | "guild";

export type QuickSwitcherFilter = "all" | "text" | "voice" | "user" | "guild";

export interface QuickSwitcherResult {
  type: QuickSwitcherResultType;
  channel_id: number | null;
  name: string | null;
  channel_type: string | null;
  category_name: string | null;
  server_id: number | null;
  server_name: string | null;
  server_icon_url: string | null;
  mention_count: number;
  unread: boolean;
  user_id: number | null;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
  status: string | null;
  recipient_ids: number[] | null;
}

export interface QuickSwitcherResponse {
  default_view: boolean;
  previous_channels: QuickSwitcherResult[];
  mentions: QuickSwitcherResult[];
  results: QuickSwitcherResult[];
}

/** Leading-character prefixes that narrow results, per Discord's protip. */
export const PREFIX_TO_FILTER: Record<string, QuickSwitcherFilter> = {
  "@": "user",
  "#": "text",
  "!": "voice",
  "*": "guild",
};

/** Parse the raw input into a backend `filter` + prefix-stripped `query`. */
export function parseQuickSwitcherInput(raw: string): {
  filter: QuickSwitcherFilter;
  query: string;
} {
  const first = raw.charAt(0);
  const filter = PREFIX_TO_FILTER[first];
  if (filter) {
    return { filter, query: raw.slice(1).trimStart() };
  }
  return { filter: "all", query: raw };
}
