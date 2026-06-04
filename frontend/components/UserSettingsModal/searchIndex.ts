/**
 * Static, curated search index for the User Settings modal.
 *
 * Settings content lives across many components as hardcoded strings, and a
 * section only mounts when active — so DOM scraping can't see inactive sections.
 * A curated index is the reliable approach: every section, sub-section, and the
 * notable settings inside each are listed here with a navigation target so a
 * result click can open the right section AND scroll to the right sub-section.
 *
 * Only the 7 real-content sections are indexed; the disabled "coming soon"
 * placeholder sections (nitro, billing, …) are intentionally excluded.
 */
import type { SettingsSection } from "./types";

/** Which sub-section state machine an entry belongs to (each section keeps its own). */
export type SubKind = "account" | "appearance" | "accessibility" | "data-privacy";

/** A single searchable destination in the settings modal. */
export interface SettingsSearchEntry {
  /** Stable unique id (used as React key + active-row tracking). */
  id: string;
  /** Section to open on select. */
  section: SettingsSection;
  /** Sub-section state machine to drive (only for the four sub-sectioned views). */
  subKind?: SubKind;
  /** Sub-section id within `subKind` to scroll to. */
  subId?: string;
  /** Primary label shown (bold) in the result row. */
  title: string;
  /** Path shown under the title, e.g. "Appearance › Messages". */
  breadcrumb: string;
  /** 0 = section, 1 = sub-section, 2 = a setting inside a sub-section. Lower ranks higher. */
  depth: 0 | 1 | 2;
  /** Extra match terms (synonyms / related words) that don't appear in the title. */
  keywords: string[];
}

/* ── Raw, human-friendly source structure (flattened into entries below) ───── */
interface RawItem {
  title: string;
  keywords?: string[];
}
interface RawSub {
  id: string;
  label: string;
  keywords?: string[];
  items?: RawItem[];
}
interface RawSection {
  section: SettingsSection;
  label: string;
  keywords?: string[];
  subKind?: SubKind;
  /** Sub-sections (for the four scroll-spy / anchored views). */
  subs?: RawSub[];
  /** Section-level settings for tabbed / flat views (Profiles, Content & Social, Keybinds). */
  items?: RawItem[];
}

const RAW: RawSection[] = [
  {
    section: "account",
    label: "Account",
    subKind: "account",
    keywords: ["profile info", "security"],
    subs: [
      {
        id: "account-info",
        label: "Account Info",
        keywords: ["username", "email", "phone number", "phone"],
        items: [
          { title: "Username", keywords: ["change username", "handle"] },
          { title: "Email", keywords: ["change email", "reveal email"] },
          { title: "Phone Number", keywords: ["add phone", "reveal phone"] },
        ],
      },
      {
        id: "password-security",
        label: "Password & Security",
        keywords: ["2fa", "two factor", "mfa", "authentication", "devices"],
        items: [
          { title: "Password", keywords: ["change password", "update password"] },
          { title: "Multi-Factor Authentication", keywords: ["2fa", "two factor", "mfa", "authenticator", "set up"] },
          { title: "Logged-in Devices", keywords: ["sessions", "logged in", "sign out devices"] },
        ],
      },
      {
        id: "account-standing",
        label: "Account Standing",
        keywords: ["restrictions", "warnings", "violations", "good standing"],
      },
      {
        id: "family-centre",
        label: "Family Center",
        keywords: ["parental", "teen", "supervision", "kids", "family centre"],
      },
    ],
  },
  {
    section: "profile",
    label: "Profiles",
    keywords: ["edit profile", "user profile", "main profile", "per-server profile"],
    items: [
      { title: "Display Name", keywords: ["nickname", "name"] },
      { title: "Pronouns" },
      { title: "Avatar", keywords: ["profile picture", "pfp", "change avatar"] },
      { title: "Avatar Decoration", keywords: ["decoration"] },
      { title: "Nameplate" },
      { title: "Profile Effect", keywords: ["effect"] },
      { title: "Banner Color", keywords: ["banner colour", "banner"] },
      { title: "Bio", keywords: ["about me", "description"] },
      { title: "Server Tag", keywords: ["tag", "clan tag"] },
      { title: "Legacy Username Badge", keywords: ["badge", "legacy"] },
      { title: "Per-server Profiles", keywords: ["server nickname", "per server"] },
    ],
  },
  {
    section: "content-social",
    label: "Content & Social",
    keywords: ["privacy", "dms", "direct messages", "social"],
    items: [
      { title: "Sensitive content filters", keywords: ["mature", "graphic media", "nsfw", "blur", "explicit"] },
      { title: "Mature Sexual Media", keywords: ["nsfw", "explicit", "sexual"] },
      { title: "Graphic Media", keywords: ["violence", "gore", "graphic"] },
      { title: "Direct Message spam", keywords: ["dm spam", "spam inbox", "filter spam"] },
      { title: "Age-restricted content", keywords: ["18+", "age restricted", "nsfw commands"] },
      { title: "Social Permissions", keywords: ["dm permissions", "who can dm"] },
      { title: "Direct Messages", keywords: ["allow dms", "dm settings"] },
      { title: "Message requests", keywords: ["message requests", "filter messages"] },
      { title: "Friend Requests", keywords: ["who can add me", "everyone", "friend of friends", "server members"] },
      { title: "Connected Games", keywords: ["connected games", "game connections"] },
    ],
  },
  {
    section: "data-privacy",
    label: "Data & Privacy",
    subKind: "data-privacy",
    keywords: ["data", "privacy", "personalization"],
    subs: [
      {
        id: "uses-your-data",
        label: "How Discord Uses Your Data",
        keywords: ["data collection", "personalize", "sponsored content", "telemetry"],
        items: [
          { title: "Use data to improve Discord", keywords: ["improve", "analytics"] },
          { title: "Use my Discord activity to personalize Sponsored Content", keywords: ["ads", "sponsored", "quests"] },
          { title: "Use third-party data to personalize Sponsored Content", keywords: ["advertisers", "third party"] },
          { title: "Use data to personalize my Discord experience", keywords: ["personalize"] },
          { title: "Allow my voice to be recorded in Clips", keywords: ["clips", "voice recording"] },
        ],
      },
      {
        id: "profile-privacy",
        label: "Profile Privacy",
        keywords: ["who can see profile", "share profile", "friends only"],
        items: [
          { title: "Share my full profile with", keywords: ["friends & all servers", "friends only", "small servers"] },
        ],
      },
      {
        id: "request-your-data",
        label: "Request Your Data",
        keywords: ["download data", "export data", "data request", "gdpr"],
      },
    ],
  },
  {
    section: "appearance",
    label: "Appearance",
    subKind: "appearance",
    keywords: ["theme", "look", "display"],
    subs: [
      {
        id: "theme",
        label: "Theme",
        keywords: ["dark mode", "light mode", "onyx", "ash", "colour theme", "color theme"],
        items: [
          { title: "Default Themes", keywords: ["light", "ash", "dark", "onyx", "sync with computer"] },
          { title: "Colour Themes", keywords: ["color themes", "custom theme", "nitro themes"] },
          { title: "Sync theme across my devices", keywords: ["sync theme"] },
          { title: "Apply theme to other users' profiles", keywords: ["apply theme"] },
        ],
      },
      { id: "app-icon", label: "App Icon", keywords: ["icon", "app icon"] },
      {
        id: "messages",
        label: "Messages",
        keywords: ["media", "embeds", "spoilers", "reactions"],
        items: [
          { title: "Show embeds and link previews", keywords: ["embeds", "link preview"] },
          { title: "Show emoji reactions", keywords: ["reactions"] },
          { title: "Show spoiler content", keywords: ["spoilers", "on click", "always"] },
          { title: "Open threads in split view", keywords: ["threads", "split view"] },
          { title: "Show user avatars", keywords: ["avatars in chat"] },
          { title: "Favourites", keywords: ["favorites", "beta"] },
        ],
      },
      {
        id: "chat-box",
        label: "Chat Box",
        keywords: ["composer", "typing", "input"],
        items: [
          { title: "Preview emojis, mentions and markdown syntax as you type", keywords: ["markdown preview"] },
          { title: "Automatically convert emoticons in your messages to emojis", keywords: ["emoticons", "emoji conversion"] },
          { title: "Show stickers in autocomplete results", keywords: ["stickers autocomplete"] },
          { title: "Show send message button", keywords: ["send button"] },
        ],
      },
      {
        id: "search",
        label: "Search",
        keywords: ["dm search", "search scope"],
        items: [{ title: "By default, searching in DMs", keywords: ["search dms", "search scope"] }],
      },
      {
        id: "streamer-mode",
        label: "Streamer Mode",
        keywords: ["streaming", "hide personal info", "obs"],
        items: [
          { title: "Enable Streamer Mode", keywords: ["streaming mode"] },
          { title: "Hide my personal information", keywords: ["hide email", "hide info"] },
          { title: "Hide invite links to my Discord servers", keywords: ["hide invites"] },
          { title: "Disable all sound effects", keywords: ["mute sounds"] },
          { title: "Disable notifications", keywords: ["mute notifications"] },
        ],
      },
    ],
  },
  {
    section: "accessibility",
    label: "Accessibility",
    subKind: "accessibility",
    keywords: ["a11y", "contrast", "motion", "text size"],
    subs: [
      {
        id: "text-readability",
        label: "Text Readability",
        keywords: ["font size", "readability"],
        items: [
          { title: "Text size in chat", keywords: ["font size", "chat font"] },
          { title: "Always underline links", keywords: ["underline links"] },
          { title: "Display Name Styles", keywords: ["name styles", "font effect"] },
        ],
      },
      {
        id: "visual-density",
        label: "Visual Density",
        keywords: ["compact", "spacious", "density", "spacing"],
        items: [
          { title: "UI Density", keywords: ["compact", "default", "spacious"] },
          { title: "Chat Message Display", keywords: ["cozy", "compact messages"] },
          { title: "Space Between Message Groups", keywords: ["message spacing"] },
        ],
      },
      {
        id: "colour-contrast",
        label: "Colour & Contrast",
        keywords: ["color contrast", "saturation", "high contrast", "role colours"],
        items: [
          { title: "Saturation", keywords: ["colour saturation", "color saturation"] },
          { title: "Apply saturation setting to custom colours", keywords: ["custom colours saturation"] },
          { title: "Enable High Contrast Mode", keywords: ["high contrast"] },
          { title: "Role Colours", keywords: ["role colors", "in names", "everywhere", "nowhere"] },
          { title: "Show on/off indicators", keywords: ["toggle icons", "on off indicators"] },
        ],
      },
      {
        id: "reduced-motion",
        label: "Reduced Motion",
        keywords: ["animations", "gifs", "motion", "reduce motion"],
        items: [
          { title: "Enable Reduced Motion", keywords: ["reduce motion", "less animation"] },
          { title: "Play GIFs when Discord is focused", keywords: ["autoplay gifs"] },
          { title: "Play animated emojis", keywords: ["animated emoji"] },
          { title: "Play sticker animations", keywords: ["animate stickers"] },
        ],
      },
      {
        id: "audio-screen",
        label: "Audio & Screen Reader",
        keywords: ["tts", "text to speech", "screen reader", "image descriptions"],
        items: [
          { title: "Text-to-speech rate", keywords: ["tts rate", "speech speed"] },
          { title: "Show image descriptions", keywords: ["alt text", "image descriptions"] },
          { title: "Use the legacy chat input", keywords: ["legacy input", "screen reader input"] },
        ],
      },
    ],
  },
  {
    section: "keybinds",
    label: "Keybinds",
    keywords: ["keyboard shortcuts", "hotkeys", "shortcuts", "bindings"],
    items: [
      { title: "Toggle mute", keywords: ["mute shortcut"] },
      { title: "Toggle deafen", keywords: ["deafen shortcut"] },
      { title: "Toggle QuickSwitcher", keywords: ["quick switcher", "cmd k"] },
      { title: "Edit Message", keywords: ["edit message shortcut"] },
      { title: "Mark channel as read", keywords: ["mark read"] },
      { title: "Toggle emoji picker", keywords: ["emoji picker shortcut"] },
    ],
  },
];

/** Flattened index, built once at module load. */
export const SETTINGS_SEARCH_INDEX: SettingsSearchEntry[] = (() => {
  const out: SettingsSearchEntry[] = [];
  for (const sec of RAW) {
    out.push({
      id: `s:${sec.section}`,
      section: sec.section,
      title: sec.label,
      breadcrumb: sec.label,
      depth: 0,
      keywords: sec.keywords ?? [],
    });
    for (const sub of sec.subs ?? []) {
      const crumb = `${sec.label} › ${sub.label}`;
      out.push({
        id: `s:${sec.section}:${sub.id}`,
        section: sec.section,
        subKind: sec.subKind,
        subId: sub.id,
        title: sub.label,
        breadcrumb: crumb,
        depth: 1,
        keywords: sub.keywords ?? [],
      });
      for (const item of sub.items ?? []) {
        out.push({
          id: `s:${sec.section}:${sub.id}:${item.title}`,
          section: sec.section,
          subKind: sec.subKind,
          subId: sub.id,
          title: item.title,
          breadcrumb: crumb,
          depth: 2,
          keywords: item.keywords ?? [],
        });
      }
    }
    for (const item of sec.items ?? []) {
      out.push({
        id: `s:${sec.section}:${item.title}`,
        section: sec.section,
        title: item.title,
        breadcrumb: sec.label,
        depth: 2,
        keywords: item.keywords ?? [],
      });
    }
  }
  return out;
})();

/* ── Matching ──────────────────────────────────────────────────────────────
 * Token-AND substring matching: every whitespace-separated query word must be
 * a substring of the entry's title, breadcrumb, or one of its keywords. Precise
 * and Discord-like ("pho" → "Phone Number", not a loose subsequence elsewhere);
 * synonym keywords in the index cover what a bare substring would miss.
 */

/** Lowercase + strip diacritics so "naïve"/"naive" and case don't matter. */
function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
}

/**
 * Returns true when EVERY query token is a substring of at least one of
 * `terms`. An empty query matches everything (so content renders normally when
 * not searching). Used both by the nav-section filter and by content components
 * (via FilterRow) to hide non-matching setting rows.
 */
export function matchesQuery(query: string, terms: (string | undefined | null)[]): boolean {
  const q = normalize(query);
  if (!q) return true;
  const tokens = q.split(/\s+/).filter(Boolean);
  const hay = terms.filter((t): t is string => Boolean(t)).map(normalize);
  return tokens.every((tok) => hay.some((h) => h.includes(tok)));
}

/** The set of sections that contain at least one entry matching the query. */
export function matchingSections(query: string): Set<SettingsSection> {
  const set = new Set<SettingsSection>();
  if (!normalize(query)) return set;
  for (const e of SETTINGS_SEARCH_INDEX) {
    if (matchesQuery(query, [e.title, e.breadcrumb, ...e.keywords])) set.add(e.section);
  }
  return set;
}
