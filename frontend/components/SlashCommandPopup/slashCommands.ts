export type SlashScope = "dm" | "server" | "both";

export type SlashAction =
  /** Append a static suffix after the optional `message` param. /shrug, /tableflip, /unflip */
  | { kind: "appendSuffix"; suffix: string; messageParam?: string }
  /** Wrap the required `message` param with left/right. /me, /spoiler */
  | { kind: "wrap"; left: string; right: string; messageParam: string }
  /** Send `@user message`. /msg */
  | { kind: "msgUser"; userParam: string; messageParam: string }
  /** Open the inline GIF picker driven by the `query` param. /gif */
  | { kind: "openGif"; queryParam: string }
  /** Open the inline sticker picker driven by the `query` param. /sticker */
  | { kind: "openSticker"; queryParam: string }
  /** Echo the filled command back as `/cmd val1 val2 ...`. Used for the
   *  server moderation/utility commands (/ban, /kick, /nick, /thread,
   *  /timeout) which have no real backend in this single-user clone — the
   *  text just lands in the channel as a system-style record. */
  | { kind: "serverAction" };

export type SlashParamKind =
  | "text"
  | "user"
  | "gifQuery"
  | "stickerQuery"
  | "select";

export interface SelectOption {
  /** Canonical value written into the sent message body. */
  value: string;
  /** Human-readable label shown in the dropdown + the chip. */
  label: string;
}

export interface SlashParam {
  name: string;
  required: boolean;
  /** Determines which popup renders above the bar when this param is focused. */
  kind?: SlashParamKind;
  /** Placeholder shown inside the editable pill before the user types. */
  placeholder?: string;
  /** Description shown in the arg-hint banner above the composer. */
  description?: string;
  /** Only when `kind === "select"`: the canonical option list. */
  options?: SelectOption[];
}

export interface SlashCommand {
  name: string;
  description: string;
  scope: SlashScope;
  action: SlashAction;
  params?: SlashParam[];
}

const MSG_TEXT: SlashParam = {
  name: "message",
  required: false,
  kind: "text",
  placeholder: "message",
  description: "Your message",
};

const DELETE_MESSAGES_OPTIONS: SelectOption[] = [
  { value: "Don't Delete Any", label: "Don't Delete Any" },
  { value: "Previous Hour", label: "Previous Hour" },
  { value: "Previous 6 Hours", label: "Previous 6 Hours" },
  { value: "Previous 12 Hours", label: "Previous 12 Hours" },
  { value: "Previous 24 Hours", label: "Previous 24 Hours" },
  { value: "Previous 3 Days", label: "Previous 3 Days" },
  { value: "Previous 7 Days", label: "Previous 7 Days" },
];

const TIMEOUT_DURATION_OPTIONS: SelectOption[] = [
  { value: "60 secs", label: "60 secs" },
  { value: "5 mins", label: "5 mins" },
  { value: "10 mins", label: "10 mins" },
  { value: "1 hour", label: "1 hour" },
  { value: "1 day", label: "1 day" },
  { value: "1 week", label: "1 week" },
];

export const BUILT_IN_COMMANDS: SlashCommand[] = [
  {
    name: "ban",
    description: "Bans the user.",
    scope: "server",
    action: { kind: "serverAction" },
    params: [
      {
        name: "user",
        required: true,
        kind: "user",
        placeholder: "user",
        description: "The user to ban",
      },
      {
        name: "delete_messages",
        required: true,
        kind: "select",
        placeholder: "delete_messages",
        description: "How much of their recent message history to delete",
        options: DELETE_MESSAGES_OPTIONS,
      },
      {
        name: "reason",
        required: false,
        kind: "text",
        placeholder: "reason",
        description: "Reason for the ban",
      },
    ],
  },
  {
    name: "kick",
    description: "Kicks the user.",
    scope: "server",
    action: { kind: "serverAction" },
    params: [
      {
        name: "user",
        required: true,
        kind: "user",
        placeholder: "user",
        description: "The user to kick",
      },
      {
        name: "reason",
        required: false,
        kind: "text",
        placeholder: "reason",
        description: "Reason for the kick",
      },
    ],
  },
  {
    name: "nick",
    description: "Change nickname on this server.",
    scope: "server",
    action: { kind: "serverAction" },
    params: [
      {
        // Optional — submitting with no value resets the nickname to the
        // user's username (Discord-parity).
        name: "new_nick",
        required: false,
        kind: "text",
        placeholder: "new_nick",
        description: "New nickname",
      },
    ],
  },
  {
    name: "thread",
    description: "Start a thread in this channel.",
    scope: "server",
    action: { kind: "serverAction" },
    params: [
      {
        name: "name",
        required: true,
        kind: "text",
        placeholder: "name",
        description: "Thread name",
      },
      {
        name: "message",
        required: true,
        kind: "text",
        placeholder: "message",
        description: "First message in the thread",
      },
    ],
  },
  {
    name: "timeout",
    description: "Timeout the user.",
    scope: "server",
    action: { kind: "serverAction" },
    params: [
      {
        name: "user",
        required: true,
        kind: "user",
        placeholder: "user",
        description: "The user to timeout",
      },
      {
        name: "duration",
        required: true,
        kind: "select",
        placeholder: "duration",
        description: "How long they should be timed out for",
        options: TIMEOUT_DURATION_OPTIONS,
      },
      {
        name: "reason",
        required: false,
        kind: "text",
        placeholder: "reason",
        description: "Reason for the timeout",
      },
    ],
  },
  {
    name: "gif",
    description: "Search Animated GIFs on the Web",
    scope: "both",
    action: { kind: "openGif", queryParam: "query" },
    params: [
      {
        name: "query",
        required: true,
        kind: "gifQuery",
        placeholder: "query",
        description: "Search for a GIF",
      },
    ],
  },
  {
    name: "me",
    description: "Displays text with emphasis.",
    scope: "both",
    action: { kind: "wrap", left: "*", right: "*", messageParam: "message" },
    params: [
      {
        name: "message",
        required: true,
        kind: "text",
        placeholder: "message",
        description: "Your message",
      },
    ],
  },
  {
    name: "msg",
    description: "Message user",
    scope: "both",
    action: { kind: "msgUser", userParam: "user", messageParam: "message" },
    params: [
      {
        name: "user",
        required: true,
        kind: "user",
        placeholder: "user",
        description: "The user to message",
      },
      {
        name: "message",
        required: true,
        kind: "text",
        placeholder: "message",
        description: "Message to send",
      },
    ],
  },
  {
    name: "shrug",
    description: "Appends ¯\\_(ツ)_/¯ to your message.",
    scope: "both",
    action: { kind: "appendSuffix", suffix: "¯\\_(ツ)_/¯", messageParam: "message" },
    params: [MSG_TEXT],
  },
  {
    name: "spoiler",
    description: "Marks your message as a spoiler.",
    scope: "both",
    action: { kind: "wrap", left: "||", right: "||", messageParam: "message" },
    params: [
      {
        name: "message",
        required: true,
        kind: "text",
        placeholder: "message",
        description: "Your message",
      },
    ],
  },
  {
    name: "sticker",
    description: "Search your stickers",
    scope: "both",
    action: { kind: "openSticker", queryParam: "query" },
    params: [
      {
        name: "query",
        required: true,
        kind: "stickerQuery",
        placeholder: "query",
        description: "Search for a sticker",
      },
    ],
  },
  {
    name: "tableflip",
    description: "Appends (╯°□°)╯︵ ┻━┻ to your message.",
    scope: "both",
    action: { kind: "appendSuffix", suffix: "(╯°□°)╯︵ ┻━┻", messageParam: "message" },
    params: [MSG_TEXT],
  },
  {
    name: "unflip",
    description: "Appends ┬─┬ノ( º _ ºノ) to your message.",
    scope: "both",
    action: { kind: "appendSuffix", suffix: "┬─┬ノ( º _ ºノ)", messageParam: "message" },
    params: [MSG_TEXT],
  },
];

export function visibleCommands(scope: "dm" | "server"): SlashCommand[] {
  return BUILT_IN_COMMANDS.filter((c) => c.scope === "both" || c.scope === scope);
}

export function filterCommands(commands: SlashCommand[], query: string): SlashCommand[] {
  const q = query.toLowerCase();
  if (!q) return commands;
  return commands.filter((c) => c.name.startsWith(q));
}
