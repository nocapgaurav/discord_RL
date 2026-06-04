import React, { useId } from "react";

export * from "./server-menu";
export * from "./empty-states";
export { SpeakMessageIcon } from "./SpeakIcons";

interface IconProps {
  className?: string;
  width?: number;
  height?: number;
  color?: string;
}

/* ─── Discord logo (Clyde) ─────────────────────────────────────────────────── */
export function DiscordLogoIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg
      className={className}
      aria-label="Discord"
      viewBox="0 0 24 24"
      width={width}
      height={height}
      fill="currentColor"
    >
      <path d="M19.73 4.87a18.2 18.2 0 0 0-4.6-1.44c-.21.4-.4.8-.58 1.21-1.69-.25-3.4-.25-5.1 0-.18-.41-.37-.82-.59-1.2-1.6.27-3.14.75-4.6 1.43A19.04 19.04 0 0 0 .96 17.7a18.43 18.43 0 0 0 5.63 2.87c.46-.62.86-1.28 1.2-1.98-.65-.25-1.29-.55-1.9-.92.17-.12.32-.24.47-.37 3.58 1.7 7.7 1.7 11.28 0l.46.37c-.6.36-1.25.67-1.9.92.35.7.75 1.35 1.2 1.98 2.03-.63 3.94-1.6 5.64-2.87.47-4.87-.78-9.09-3.3-12.83ZM8.3 15.12c-1.1 0-2-1.02-2-2.27 0-1.24.88-2.26 2-2.26s2.02 1.02 2 2.26c0 1.25-.89 2.27-2 2.27Zm7.4 0c-1.1 0-2-1.02-2-2.27 0-1.24.88-2.26 2-2.26s2.02 1.02 2 2.26c0 1.25-.88 2.27-2 2.27Z" />
    </svg>
  );
}

/* ─── Friends ──────────────────────────────────────────────────────────────── */
export function FriendsIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M13 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
      <path d="M3 5v-.75C3 3.56 3.56 3 4.25 3s1.24.56 1.33 1.25C6.12 8.65 9.46 12 13 12h1a8 8 0 0 1 8 8 2 2 0 0 1-2 2 .21.21 0 0 1-.2-.15 7.65 7.65 0 0 0-1.32-2.3c-.15-.2-.42-.06-.39.17l.25 2c.02.15-.1.28-.25.28H9a2 2 0 0 1-2-2v-2.22c0-1.57-.67-3.05-1.53-4.37A15.85 15.85 0 0 1 3 5Z" />
    </svg>
  );
}

/* ─── Shop ─────────────────────────────────────────────────────────────────── */
export function ShopIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M2.63 4.19A3 3 0 0 1 5.53 2H7a1 1 0 0 1 1 1v3.98a3.07 3.07 0 0 1-.3 1.35A2.97 2.97 0 0 1 4.98 10c-2 0-3.44-1.9-2.9-3.83l.55-1.98ZM10 2a1 1 0 0 0-1 1v4a3 3 0 0 0 3 3 3 3 0 0 0 3-2.97V3a1 1 0 0 0-1-1h-4ZM17 2a1 1 0 0 0-1 1v3.98a3.65 3.65 0 0 0 0 .05A2.95 2.95 0 0 0 19.02 10c2 0 3.44-1.9 2.9-3.83l-.55-1.98A3 3 0 0 0 18.47 2H17Z" />
      <path d="M21 11.42V19a3 3 0 0 1-3 3h-2.75a.25.25 0 0 1-.25-.25V16a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v5.75c0 .14-.11.25-.25.25H6a3 3 0 0 1-3-3v-7.58c0-.18.2-.3.37-.24a4.46 4.46 0 0 0 4.94-1.1c.1-.12.3-.12.4 0a4.49 4.49 0 0 0 6.58 0c.1-.12.3-.12.4 0a4.45 4.45 0 0 0 4.94 1.1c.17-.07.37.06.37.24Z" />
    </svg>
  );
}

/* ─── Quests ───────────────────────────────────────────────────────────────── */
export function QuestsIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M7.5 21.7a8.95 8.95 0 0 1 9 0 1 1 0 0 0 1-1.73c-.6-.35-1.24-.64-1.9-.87.54-.3 1.05-.65 1.52-1.07a3.98 3.98 0 0 0 5.49-1.8.77.77 0 0 0-.24-.95 3.98 3.98 0 0 0-2.02-.76A4 4 0 0 0 23 10.47a.76.76 0 0 0-.71-.71 4.06 4.06 0 0 0-1.6.22 3.99 3.99 0 0 0 .54-5.35.77.77 0 0 0-.95-.24c-.75.36-1.37.95-1.77 1.67V6a4 4 0 0 0-4.9-3.9.77.77 0 0 0-.6.72 4 4 0 0 0 3.7 4.17c.89 1.3 1.3 2.95 1.3 4.51 0 3.66-2.75 6.5-6 6.5s-6-2.84-6-6.5c0-1.56.41-3.21 1.3-4.51A4 4 0 0 0 11 2.82a.77.77 0 0 0-.6-.72 4.01 4.01 0 0 0-4.9 3.96A4.02 4.02 0 0 0 3.73 4.4a.77.77 0 0 0-.95.24 3.98 3.98 0 0 0 .55 5.35 4 4 0 0 0-1.6-.22.76.76 0 0 0-.72.71l-.01.28a4 4 0 0 0 2.65 3.77c-.75.06-1.45.33-2.02.76-.3.22-.4.62-.24.95a4 4 0 0 0 5.49 1.8c.47.42.98.78 1.53 1.07-.67.23-1.3.52-1.91.87a1 1 0 1 0 1 1.73Z" />
    </svg>
  );
}

/* ─── Plus (Add) ───────────────────────────────────────────────────────────── */
export function PlusIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M13 5a1 1 0 1 0-2 0v6H5a1 1 0 1 0 0 2h6v6a1 1 0 1 0 2 0v-6h6a1 1 0 1 0 0-2h-6V5Z" />
    </svg>
  );
}

/* ─── Add Server (circle plus) ─────────────────────────────────────────────── */
export function AddServerIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" d="M12 23a11 11 0 1 0 0-22 11 11 0 0 0 0 22Zm0-17a1 1 0 0 1 1 1v4h4a1 1 0 1 1 0 2h-4v4a1 1 0 1 1-2 0v-4H7a1 1 0 1 1 0-2h4V7a1 1 0 0 1 1-1Z" clipRule="evenodd" />
    </svg>
  );
}

/* ─── Discover / Compass ───────────────────────────────────────────────────── */
export function DiscoverIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />
      <path fillRule="evenodd" d="M23 12a11 11 0 1 1-22 0 11 11 0 0 1 22 0ZM7.74 9.3A2 2 0 0 1 9.3 7.75l7.22-1.45a1 1 0 0 1 1.18 1.18l-1.45 7.22a2 2 0 0 1-1.57 1.57l-7.22 1.45a1 1 0 0 1-1.18-1.18L7.74 9.3Z" clipRule="evenodd" />
    </svg>
  );
}

/* ─── Download Apps ────────────────────────────────────────────────────────── */
export function DownloadIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 2a1 1 0 0 1 1 1v10.59l3.3-3.3a1 1 0 1 1 1.4 1.42l-5 5a1 1 0 0 1-1.4 0l-5-5a1 1 0 1 1 1.4-1.42l3.3 3.3V3a1 1 0 0 1 1-1ZM3 20a1 1 0 1 0 0 2h18a1 1 0 1 0 0-2H3Z" />
    </svg>
  );
}

/* ─── Add to Favourites (bookmark) ─────────────────────────────────────────── */
export function AddToFavouritesIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path
        d="M6 4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16.06a1 1 0 0 1-1.51.86L12 18.12l-4.49 2.8A1 1 0 0 1 6 20.06V4Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* ─── New Group DM ─────────────────────────────────────────────────────────── */
export function NewGroupDmIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M19 14a1 1 0 0 1 1 1v3h3a1 1 0 1 1 0 2h-3v3a1 1 0 1 1-2 0v-3h-3a1 1 0 1 1 0-2h3v-3a1 1 0 0 1 1-1Z" />
      <path d="M20.76 12.57c.4.3 1.23.13 1.24-.37V12a10 10 0 1 0-18.44 5.36c.12.19.1.44-.04.61l-2.07 2.37A1 1 0 0 0 2.2 22h10c.5-.01.67-.84.37-1.24A3 3 0 0 1 15 16h.5a.5.5 0 0 0 .5-.5V15a3 3 0 0 1 4.76-2.43Z" />
    </svg>
  );
}

/* ─── Group placeholder (two-people silhouette — default group-icon slot) ─── */
export function GroupPlaceholderIcon({ className, width = 24, height = 24 }: IconProps) {
  // Discord's default group-DM placeholder: two EQUAL-size figures side by side,
  // heads on the same level, bodies on the same baseline. The right figure is
  // drawn last so it overlaps slightly in front of the left one. (Not the
  // Material "people" glyph, whose second figure is diagonally offset.)
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      {/* Left figure */}
      <circle cx="9" cy="9" r="2.75" />
      <path d="M9 12.4c-2.6 0-4.9 1.45-4.9 3.65V18h9.8v-1.95c0-2.2-2.3-3.65-4.9-3.65Z" />
      {/* Right figure — drawn after so it sits in front, overlapping the left. */}
      <circle cx="15" cy="9" r="2.75" />
      <path d="M15 12.4c-2.6 0-4.9 1.45-4.9 3.65V18h9.8v-1.95c0-2.2-2.3-3.65-4.9-3.65Z" />
    </svg>
  );
}

/* ─── Microphone ───────────────────────────────────────────────────────────── */
export function MicIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
      <path d="M19 11a1 1 0 1 0-2 0 5 5 0 0 1-10 0 1 1 0 1 0-2 0 7 7 0 0 0 6 6.93V20H9a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2h-2v-2.07A7 7 0 0 0 19 11Z" />
    </svg>
  );
}

/* ─── Mic muted (Discord-style: clean mic outline + diagonal slash) ─────── */
export function MicMutedIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width={width}
      height={height}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* Mic capsule */}
      <rect x="9" y="2" width="6" height="11" rx="3" />
      {/* Stand arch + post + base */}
      <path d="M19 10v1a7 7 0 0 1-14 0v-1" />
      <line x1="12" y1="18" x2="12" y2="22" />
      <line x1="9" y1="22" x2="15" y2="22" />
      {/* Diagonal slash overlay (the "muted" indicator) */}
      <line x1="2" y1="2" x2="22" y2="22" />
    </svg>
  );
}

/* ─── Headphones ───────────────────────────────────────────────────────────── */
export function HeadphonesIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 2.00305C6.486 2.00305 2 6.48805 2 13.0031V19.0031C2 20.1071 2.895 21.0031 4 21.0031H6C7.105 21.0031 8 20.1071 8 19.0031V16.0031C8 14.8991 7.105 14.0031 6 14.0031H4V13.0031C4 7.59105 7.589 4.00305 12 4.00305C16.411 4.00305 20 7.59105 20 13.0031V14.0031H18C16.895 14.0031 16 14.8991 16 16.0031V19.0031C16 20.1071 16.895 21.0031 18 21.0031H20C21.105 21.0031 22 20.1071 22 19.0031V13.0031C22 6.48805 17.514 2.00305 12 2.00305Z" />
    </svg>
  );
}

/* ─── Headphones — Deafened ────────────────────────────────────────────────
 * Same headphone path as `HeadphonesIcon`, with a diagonal slash carved out
 * (mask) and re-drawn in `currentColor` on top — mirrors the mic's muted
 * variant in stroke style + carries the same red tint via the CSS class
 * `ctrlBtnMuted` set from UserPanel. The 4px mask line gives the slash a
 * visible halo so it reads cleanly against the filled headphones; the 2px
 * stroke on top is the slash itself. */
export function HeadphonesDeafenedIcon({ className, width = 24, height = 24 }: IconProps) {
  const maskId = useId();
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <defs>
        <mask id={maskId}>
          <rect width="24" height="24" fill="white" />
          <line x1="2" y1="2" x2="22" y2="22" stroke="black" strokeWidth="4" />
        </mask>
      </defs>
      <path
        mask={`url(#${maskId})`}
        d="M12 2.00305C6.486 2.00305 2 6.48805 2 13.0031V19.0031C2 20.1071 2.895 21.0031 4 21.0031H6C7.105 21.0031 8 20.1071 8 19.0031V16.0031C8 14.8991 7.105 14.0031 6 14.0031H4V13.0031C4 7.59105 7.589 4.00305 12 4.00305C16.411 4.00305 20 7.59105 20 13.0031V14.0031H18C16.895 14.0031 16 14.8991 16 16.0031V19.0031C16 20.1071 16.895 21.0031 18 21.0031H20C21.105 21.0031 22 20.1071 22 19.0031V13.0031C22 6.48805 17.514 2.00305 12 2.00305Z"
      />
      <line
        x1="2"
        y1="2"
        x2="22"
        y2="22"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/* ─── User Settings / Cog ──────────────────────────────────────────────────── */
export function SettingsIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" d="M10.56 1.1c-.46.05-.7.53-.64.98L10.3 4.3a7.64 7.64 0 0 0-1.88 1.1l-2.03-.93c-.4-.18-.88-.07-1.13.28a10.16 10.16 0 0 0-1.43 3.34c-.1.47.14.93.54 1.14l1.84.97a7.7 7.7 0 0 0 0 2.18l-1.84.97c-.4.2-.64.67-.54 1.14.28 1.2.8 2.34 1.43 3.34.25.35.73.46 1.13.28l2.03-.93c.58.44 1.21.8 1.88 1.1l-.38 2.22c-.08.45.18.92.64.98a10.21 10.21 0 0 0 2.88 0c.46-.06.72-.53.64-.98l-.38-2.22a7.64 7.64 0 0 0 1.88-1.1l2.03.93c.4.18.88.07 1.13-.28.63-1 1.15-2.14 1.43-3.34.1-.47-.14-.93-.54-1.14l-1.84-.97a7.7 7.7 0 0 0 0-2.18l1.84-.97c.4-.2.64-.67.54-1.14a10.16 10.16 0 0 0-1.43-3.34c-.25-.35-.73-.46-1.13-.28l-2.03.93a7.64 7.64 0 0 0-1.88-1.1l.38-2.22c.08-.45-.18-.92-.64-.98a10.21 10.21 0 0 0-2.88 0ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" clipRule="evenodd" />
    </svg>
  );
}

/* ─── Inbox / Notification Bell ───────────────────────────────────────────── */
export function InboxIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d="M5 2a3 3 0 0 0-3 3v14a3 3 0 0 0 3 3h14a3 3 0 0 0 3-3V5a3 3 0 0 0-3-3H5ZM4 5.5C4 4.67 4.67 4 5.5 4h13c.83 0 1.5.67 1.5 1.5v6c0 .83-.67 1.5-1.5 1.5h-2.65c-.5 0-.85.5-.85 1a3 3 0 1 1-6 0c0-.5-.35-1-.85-1H5.5A1.5 1.5 0 0 1 4 11.5v-6Z" />
    </svg>
  );
}

/* ─── Help / Question mark ─────────────────────────────────────────────────── */
export function HelpIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" d="M12 23a11 11 0 1 0 0-22 11 11 0 0 0 0 22ZM10.5 8.5a1.5 1.5 0 0 1 3 0v.02a1.5 1.5 0 0 1-.56 1.17l-.94.75a1 1 0 0 0-.38.78V12a1 1 0 0 0 2 0v-.1l.65-.5A3.5 3.5 0 0 0 15.5 8.5a3.5 3.5 0 0 0-7 0 1 1 0 0 0 2 0Zm1.5 7a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z" clipRule="evenodd" />
    </svg>
  );
}

/* ─── Chevron down ─────────────────────────────────────────────────────────── */
export function ChevronDownIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M5.3 9.3a1 1 0 0 1 1.4 0l5.3 5.29 5.3-5.3a1 1 0 1 1 1.4 1.42l-6 6a1 1 0 0 1-1.4 0l-6-6a1 1 0 0 1 0-1.42Z" />
    </svg>
  );
}

/* ─── Server-rail folder caret (filled down-triangle) ──────────────────────── */
export function FolderCaretIcon({ className, width = 18, height = 18 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M5 8h14l-7 8z" />
    </svg>
  );
}

/* ─── Play arrow (TTS preview etc.) ────────────────────────────────────────── */
export function PlayIcon({ className, width = 16, height = 16 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M8 5.14v13.72a1 1 0 0 0 1.55.83l10.29-6.86a1 1 0 0 0 0-1.66L9.55 4.3A1 1 0 0 0 8 5.14Z" />
    </svg>
  );
}

/* ─── Image attachment badge (Discord's "N image(s)" footer glyph) ───────── */
export function ImageAttachmentIcon({ className, width = 20, height = 20 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" clipRule="evenodd" d="M2 5a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V5Zm13.35 8.13 3.5 4.67c.37.5.02 1.2-.6 1.2H5.81a.75.75 0 0 1-.59-1.22l1.86-2.32a1.5 1.5 0 0 1 2.34 0l.5.64 2.23-2.97a2 2 0 0 1 3.2 0ZM10.2 5.98c.23-.91-.88-1.55-1.55-.9a.93.93 0 0 1-1.3 0c-.67-.65-1.78-.01-1.55.9a.93.93 0 0 1-.65 1.12c-.9.26-.9 1.54 0 1.8.48.14.77.63.65 1.12-.23.91.88 1.55 1.55.9a.93.93 0 0 1 1.3 0c.67.65 1.78.01 1.55-.9a.93.93 0 0 1 .65-1.12c.9-.26.9-1.54 0-1.8a.93.93 0 0 1-.65-1.12Z" />
    </svg>
  );
}

/* ─── Search / Find ────────────────────────────────────────────────────────── */
export function SearchIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" d="M15.62 17.03a9 9 0 1 1 1.41-1.41l4.68 4.67a1 1 0 0 1-1.42 1.42l-4.67-4.68ZM17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z" clipRule="evenodd" />
    </svg>
  );
}

/* ─── Wumpus robot mascot (for Active Now empty state) ─────────────────────── */
export function WumpusIcon({ className, width = 96, height = 96 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 104 104" width={width} height={height} fill="none">
      <circle cx="52" cy="52" r="52" fill="#5865F2" />
      {/* Body */}
      <ellipse cx="52" cy="60" rx="26" ry="22" fill="#23272A" />
      {/* Head */}
      <ellipse cx="52" cy="38" rx="22" ry="20" fill="#23272A" />
      {/* Eyes */}
      <circle cx="44" cy="36" r="6" fill="white" />
      <circle cx="60" cy="36" r="6" fill="white" />
      <circle cx="45" cy="37" r="3" fill="#23272A" />
      <circle cx="61" cy="37" r="3" fill="#23272A" />
      {/* Pupils */}
      <circle cx="46" cy="36" r="1.5" fill="white" />
      <circle cx="62" cy="36" r="1.5" fill="white" />
      {/* Nose */}
      <ellipse cx="52" cy="44" rx="5" ry="3" fill="#4E5058" />
      {/* Ears */}
      <ellipse cx="30" cy="30" rx="8" ry="10" fill="#23272A" />
      <ellipse cx="74" cy="30" rx="8" ry="10" fill="#23272A" />
      <ellipse cx="30" cy="30" rx="5" ry="7" fill="#5865F2" />
      <ellipse cx="74" cy="30" rx="5" ry="7" fill="#5865F2" />
      {/* Arms */}
      <ellipse cx="28" cy="58" rx="7" ry="12" fill="#23272A" transform="rotate(-15 28 58)" />
      <ellipse cx="76" cy="58" rx="7" ry="12" fill="#23272A" transform="rotate(15 76 58)" />
      {/* Feet */}
      <ellipse cx="42" cy="80" rx="8" ry="5" fill="#23272A" />
      <ellipse cx="62" cy="80" rx="8" ry="5" fill="#23272A" />
    </svg>
  );
}

/* ─── Dot separator ────────────────────────────────────────────────────────── */
export function DotIcon({ className, width = 4, height = 4 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 4 4" width={width} height={height} fill="currentColor">
      <circle cx="2" cy="2" r="2" />
    </svg>
  );
}

/* ─── Chevron right ────────────────────────────────────────────────────────── */
export function ChevronRightIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M9.3 5.3a1 1 0 0 0 0 1.4L14.59 12l-5.3 5.3a1 1 0 1 0 1.42 1.4l6-6a1 1 0 0 0 0-1.4l-6-6a1 1 0 0 0-1.42 0Z" />
    </svg>
  );
}

/* ─── Arrow left (Roles edit "← Back") ──────────────────────────────────────── */
export function ArrowLeftIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor" aria-hidden="true">
      <path d="M14.7 5.3a1 1 0 0 0-1.4 0l-6 6a1 1 0 0 0 0 1.4l6 6a1 1 0 0 0 1.4-1.4L9.42 12l5.3-5.3a1 1 0 0 0 0-1.4Z" />
    </svg>
  );
}

export function ArrowRightIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor" aria-hidden="true">
      <path d="M4 12a1 1 0 0 1 1-1h12.59l-4.3-4.29a1 1 0 1 1 1.42-1.42l6 6a1 1 0 0 1 0 1.42l-6 6a1 1 0 0 1-1.42-1.42l4.3-4.29H5a1 1 0 0 1-1-1Z" />
    </svg>
  );
}

/* ─── Role shield (default role badge in the Roles list — tinted by role color) */
export function RoleShieldIcon({ className, width = 24, height = 24, color = "currentColor" }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none" aria-hidden="true">
      <path
        fill={color}
        d="M12 2.25c.1 0 .2.02.3.06l7 3a.75.75 0 0 1 .45.69v5.06c0 4.6-3.06 8.7-7.5 9.92a1 1 0 0 1-.5 0C7.31 19.76 4.25 15.66 4.25 11.06V6a.75.75 0 0 1 .45-.69l7-3c.1-.04.2-.06.3-.06Z"
      />
      <path
        fill="rgba(0,0,0,0.35)"
        d="M12 8.25a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm-3.5 7.1c0-1.6 1.57-2.6 3.5-2.6s3.5 1 3.5 2.6c0 .36-.3.65-.66.65H9.16a.65.65 0 0 1-.66-.65Z"
      />
    </svg>
  );
}

/* ─── X / Close ────────────────────────────────────────────────────────────── */
export function CloseIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M18.4 4A1 1 0 0 1 19.8 5.4L13.2 12l6.6 6.6a1 1 0 0 1-1.4 1.4L11.8 13.4l-6.6 6.6a1 1 0 0 1-1.4-1.4L10.4 12 3.8 5.4A1 1 0 0 1 5.2 4L11.8 10.6 18.4 4Z" />
    </svg>
  );
}

/** Diagonal "arrows-inward" glyph — used to collapse/minimize a panel. */
export function ShrinkIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M15 4v3.59l5.3-5.3a1 1 0 1 1 1.4 1.42L16.42 9H20a1 1 0 1 1 0 2h-6a1 1 0 0 1-1-1V4a1 1 0 1 1 2 0ZM9 16.41l-5.3 5.3a1 1 0 0 1-1.4-1.42L7.58 15H4a1 1 0 1 1 0-2h6a1 1 0 0 1 1 1v6a1 1 0 1 1-2 0v-3.59Z" />
    </svg>
  );
}

/* ─── Account / Person ─────────────────────────────────────────────────────── */
export function AccountIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 2a5 5 0 1 1 0 10A5 5 0 0 1 12 2ZM4 20a8 8 0 1 1 16 0H4Z" />
    </svg>
  );
}

/* ─── Shield / Privacy ─────────────────────────────────────────────────────── */
export function PrivacyIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" d="M4 5.5a1 1 0 0 1 .65-.94l7-2.5a1 1 0 0 1 .7 0l7 2.5A1 1 0 0 1 20 5.5v6c0 3.56-2.33 6.29-5.6 7.77L12 20.35l-2.4-1.08C6.33 17.79 4 15.06 4 11.5v-6Zm7.29 6.21-1.5-1.5a1 1 0 0 0-1.58 1.23l.16.19 2 2a1 1 0 0 0 1.32.1l.1-.1 4-4a1 1 0 0 0-1.32-1.5l-.1.08-3.08 3.1-.08-.08.08.08Z" clipRule="evenodd" />
    </svg>
  );
}

/* ─── Bell / Notifications ─────────────────────────────────────────────────── */
export function NotificationsIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M19.56 17.37 18 15.82V10a6 6 0 0 0-5-5.91V3a1 1 0 0 0-2 0v1.09A6 6 0 0 0 6 10v5.82l-1.56 1.55A1 1 0 0 0 5 19h4a3 3 0 0 0 6 0h4a1 1 0 0 0 .56-1.63Z" />
    </svg>
  );
}

/* ─── Link / Connections ───────────────────────────────────────────────────── */
export function ConnectionsIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M10.59 13.41A2 2 0 0 1 10.59 10.59l2.83-2.83a2 2 0 0 1 2.83 2.83l-1.42 1.41a1 1 0 0 0 1.42 1.41l1.41-1.41a4 4 0 0 0-5.66-5.66L9.17 8.17a4 4 0 0 0 0 5.65A1 1 0 0 0 10.59 13.41ZM13.41 10.59A2 2 0 0 1 13.41 13.41l-2.83 2.83a2 2 0 0 1-2.83-2.83l1.42-1.41a1 1 0 0 0-1.42-1.41L6.34 12a4 4 0 0 0 5.66 5.66l2.83-2.83a4 4 0 0 0 0-5.65A1 1 0 0 0 13.41 10.59Z" />
    </svg>
  );
}

/* ─── Credit Card / Billing ────────────────────────────────────────────────── */
export function BillingIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" d="M2 7a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V7Zm3-1a1 1 0 0 0-1 1v1h16V7a1 1 0 0 0-1-1H5Zm-1 5v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5H4Zm3 3a1 1 0 0 0 0 2h2a1 1 0 0 0 0-2H7Z" clipRule="evenodd" />
    </svg>
  );
}

/* ─── Nitro / Lightning ────────────────────────────────────────────────────── */
export function NitroIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M13 2L4.09 12.97A1 1 0 0 0 4.87 14.5H11v7.5a.5.5 0 0 0 .93.25L19.91 11.03A1 1 0 0 0 19.13 9.5H13V2Z" />
    </svg>
  );
}

/* ─── Star / Subscriptions ─────────────────────────────────────────────────── */
export function SubscriptionsIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 2l2.83 6.17L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.17-1.1L12 2Z" />
    </svg>
  );
}

/* ─── Gift (composer "Send a gift" — Discord's two-door box + bow) ─────── */
export function GiftIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      {/* Lottie coords are centered on (0,0) with extent ±12 — wrap in a 12,12
        * translation to land them inside the standard 0..24 viewBox. */}
      <g transform="translate(12 12)">
        {/* Two-door box body (left + right halves under the lid). */}
        <path d="M-7,10 C-8.1,10 -9,9.1 -9,8 V2.5 C-9,2.224 -8.776,2 -8.5,2 H-1.5 C-1.224,2 -1,2.224 -1,2.5 V9.5 C-1,9.776 -1.224,10 -1.5,10 Z M1,9.5 C1,9.776 1.224,10 1.5,10 H7 C8.1,10 9,9.1 9,8 V2.5 C9,2.224 8.776,2 8.5,2 H1.5 C1.224,2 1,2.224 1,2.5 Z" />
        {/* Lid across the top — a single rectangle with rounded outer corners. */}
        <path d="M-10,-2 C-10,-3.105 -9.105,-4 -8,-4 H8 C9.105,-4 10,-3.105 10,-2 V-0.5 C10,-0.224 9.776,0 9.5,0 H-9.5 C-9.776,0 -10,-0.224 -10,-0.5 Z" />
        {/* Two ribbon bows on top of the lid (left + right loops). */}
        <path d="M7,-6 C7,-7.657 5.657,-9 4,-9 H3.911 C2.494,-9 1.259,-8.036 0.915,-6.661 L0,-3 H4 C5.657,-3 7,-4.343 7,-6 Z" />
        <path d="M-7,-6 C-7,-7.657 -5.657,-9 -4,-9 H-3.911 C-2.494,-9 -1.259,-8.036 -0.915,-6.661 L0,-3 H-4 C-5.657,-3 -7,-4.343 -7,-6 Z" />
      </g>
    </svg>
  );
}

/* ─── Checkmark Circle ─────────────────────────────────────────────────────── */
export function CheckCircleIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" d="M12 23a11 11 0 1 0 0-22 11 11 0 0 0 0 22Zm5.7-13.3a1 1 0 0 0-1.4-1.4L10 14.58l-2.3-2.3a1 1 0 0 0-1.4 1.42l3 3a1 1 0 0 0 1.4 0l7-7Z" clipRule="evenodd" />
    </svg>
  );
}

/* ─── Plain checkmark (for badges) ─────────────────────────────────────────── */
export function CheckIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M18.06 6.94a1.5 1.5 0 0 1 0 2.12l-8 8a1.5 1.5 0 0 1-2.12 0l-4-4a1.5 1.5 0 0 1 2.12-2.12L9 13.88l6.94-6.94a1.5 1.5 0 0 1 2.12 0Z" />
    </svg>
  );
}

/* ─── Poll radio — unselected ring / selected dot ──────────────────────────── */
export function RadioUnselectedIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" clipRule="evenodd" d="M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0 2a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z" />
    </svg>
  );
}
export function RadioSelectedIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" clipRule="evenodd" d="M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm0 2a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z" />
      <circle cx="12" cy="12" r="5" />
    </svg>
  );
}

/* ─── Edit / Pencil ────────────────────────────────────────────────────────── */
export function EditIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M21.13 2.87a3 3 0 0 0-4.24 0l-13 13A2 2 0 0 0 3.34 17L3 21a1 1 0 0 0 1 1l4-.34a2 2 0 0 0 1.13-.59l13-13a3 3 0 0 0 0-4.2Zm-2.83 1.41a1 1 0 0 1 1.42 1.42l-1.5 1.5-1.42-1.42 1.5-1.5ZM7.7 17.07l-1.96.16.16-1.96L15 6.17l1.42 1.42-8.72 9.48Z" />
    </svg>
  );
}

/* ─── External link (opens elsewhere) ──────────────────────────────────────── */
export function ExternalLinkIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M14 4a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v5a1 1 0 1 1-2 0V6.41l-6.3 6.3a1 1 0 0 1-1.4-1.42L17.58 5H15a1 1 0 0 1-1-1Z" />
      <path d="M5 6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a1 1 0 1 0-2 0v4H6V8h4a1 1 0 0 0 0-2H5Z" />
    </svg>
  );
}

/* ─── Spoiler / Mark as preview (eye) ──────────────────────────────────────── */
export function SpoilerIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 5c-7.18 0-10 6.46-10 7s2.82 7 10 7 10-6.46 10-7-2.82-7-10-7Zm0 12c-5.18 0-7.66-3.94-7.94-5C4.34 10.94 6.82 7 12 7s7.66 3.94 7.94 5c-.28 1.06-2.76 5-7.94 5Z" />
      <path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Zm0 5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Z" />
    </svg>
  );
}

/* ─── Logout / Sign out ────────────────────────────────────────────────────── */
export function LogoutIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M16 2h-2a2 2 0 0 0-2 2v1a1 1 0 0 0 2 0V4h2v16h-2v-1a1 1 0 0 0-2 0v1a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2Z" />
      <path d="M3.71 11.29 5.3 9.7a1 1 0 0 0-1.42-1.4L1.3 10.88a1 1 0 0 0 0 1.42l2.59 2.59a1 1 0 0 0 1.42-1.42l-1.6-1.58H11a1 1 0 0 0 0-2H3.71Z" />
    </svg>
  );
}

/* ─── Pencil (profile inline edit) ────────────────────────────────────────── */
export function PencilIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" d="m13.96 5.46 4.58 4.58a1 1 0 0 0 1.42 0l1.38-1.38a2 2 0 0 0 0-2.82l-3.18-3.18a2 2 0 0 0-2.82 0l-1.38 1.38a1 1 0 0 0 0 1.42ZM2.11 20.16l.73-4.22a3 3 0 0 1 .83-1.61l7.87-7.87a1 1 0 0 1 1.42 0l4.58 4.58a1 1 0 0 1 0 1.42l-7.87 7.87a3 3 0 0 1-1.6.83l-4.23.73a1.5 1.5 0 0 1-1.73-1.73Z" />
    </svg>
  );
}

/* ─── Emoji / smiley face ──────────────────────────────────────────────────── */
export function EmojiIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" fillRule="evenodd" d="M12 23a11 11 0 1 0 0-22 11 11 0 0 0 0 22ZM8.62 8.62a1.5 1.5 0 1 1-2.12 2.12 1.5 1.5 0 0 1 2.12-2.12Zm6.88 0a1.5 1.5 0 1 1 2.12 2.12 1.5 1.5 0 0 1-2.12-2.12ZM12 17a5 5 0 0 1-4.33-2.5h8.66A5 5 0 0 1 12 17Z" clipRule="evenodd" />
    </svg>
  );
}

/* ─── Plus Circle / Add ────────────────────────────────────────────────────── */
export function PlusCircleIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" fillRule="evenodd" d="M12 23a11 11 0 1 0 0-22 11 11 0 0 0 0 22Zm0-17a1 1 0 0 1 1 1v4h4a1 1 0 1 1 0 2h-4v4a1 1 0 1 1-2 0v-4H7a1 1 0 1 1 0-2h4V7a1 1 0 0 1 1-1Z" clipRule="evenodd" />
    </svg>
  );
}

/* ─── Lock / Security ──────────────────────────────────────────────────────── */
export function LockIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" d="M6 8a6 6 0 1 1 12 0v1h1a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h1V8Zm2 0v1h8V8a4 4 0 0 0-8 0Zm4 5a2 2 0 0 0-1 3.73V18a1 1 0 0 0 2 0v-1.27A2 2 0 0 0 12 13Z" clipRule="evenodd" />
    </svg>
  );
}

/* ─── Private-channel lock badge ───────────────────────────────────────────── */
/** A compact padlock overlaid on a channel-type glyph (text / voice / forum)
 *  to mark a private channel — Discord's locked-channel corner badge. Pairs
 *  with the base channel icon the way `NsfwBadgeIcon` does. */
export function ChannelLockBadgeIcon({ className, width = 10, height = 10 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" width={width} height={height} fill="currentColor">
      <path d="M5 7V5.5a3 3 0 0 1 6 0V7h.5A1.5 1.5 0 0 1 13 8.5v4A1.5 1.5 0 0 1 11.5 14h-7A1.5 1.5 0 0 1 3 12.5v-4A1.5 1.5 0 0 1 4.5 7H5Zm1.5 0h3V5.5a1.5 1.5 0 0 0-3 0V7Z" />
    </svg>
  );
}

/* ─── Locked channel-type glyphs (Create Channel modal, private mode) ───────── */
/** Shared padlock, top-right — Discord's exact locked-channel badge path. */
const LOCK_BADGE_PATH =
  "M16 4h.5v-.5a2.5 2.5 0 0 1 5 0V4h.5a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm4-.5V4h-2v-.5a1 1 0 1 1 2 0Z";

/** Hashtag with a lock — Discord's locked text-channel glyph (exact paths). */
export function HashtagLockIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" fillRule="evenodd" d={LOCK_BADGE_PATH} clipRule="evenodd" />
      <path
        fill="currentColor"
        d="M12.5 8c.28 0 .5.22.5.5V9c0 .1 0 .2.02.31.03.34-.21.69-.56.69H9.85l-.67 4h4.97l.28-1.68c.06-.34.44-.52.77-.43a3 3 0 0 0 .8.11c.27 0 .47.24.43.5l-.25 1.5H20a1 1 0 1 1 0 2h-4.15l-.86 5.16a1 1 0 0 1-1.98-.32l.8-4.84H8.86l-.86 5.16A1 1 0 0 1 6 20.84L6.82 16H3a1 1 0 1 1 0-2h4.15l.67-4H4a1 1 0 1 1 0-2h4.15l.86-5.16a1 1 0 1 1 1.98.32L10.19 8h2.31Z"
      />
    </svg>
  );
}

/** Speaker with a lock — Discord's locked voice-channel glyph (exact paths). */
export function VoiceLockIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" fillRule="evenodd" d={LOCK_BADGE_PATH} clipRule="evenodd" />
      <path
        fill="currentColor"
        d="M11 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1h-.06a1 1 0 0 1-.74-.32L5.92 17H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h2.92l4.28-4.68a1 1 0 0 1 .74-.32H11ZM20.5 12c-.28 0-.5.22-.52.5a7 7 0 0 1-5.13 6.25c-.48.13-.85.55-.85 1.05v.03c0 .6.52 1.06 1.1.92a9 9 0 0 0 6.89-8.25.48.48 0 0 0-.49-.5h-1ZM16.5 12c-.28 0-.5.23-.54.5a3 3 0 0 1-1.33 2.02c-.35.23-.63.6-.63 1.02v.14c0 .63.59 1.1 1.16.83a5 5 0 0 0 2.82-4.01c.02-.28-.2-.5-.48-.5h-1Z"
      />
    </svg>
  );
}

/** Forum bubbles with a lock — the forum glyph scaled to clear the top-right
 *  padlock (Discord ships a dedicated locked-forum glyph; we compose ours from
 *  the existing forum paths + the shared lock badge). */
export function ForumLockIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" fillRule="evenodd" d={LOCK_BADGE_PATH} clipRule="evenodd" />
      <g transform="translate(-1 3) scale(0.82)" fill="currentColor">
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M5 3a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h2v3a1 1 0 0 0 1.7.7L12.43 17H17a3 3 0 0 0 3-3V6a3 3 0 0 0-3-3H5Zm1 5a1 1 0 0 1 1-1h8a1 1 0 1 1 0 2H7a1 1 0 0 1-1-1Zm1 3a1 1 0 1 0 0 2h5a1 1 0 1 0 0-2H7Z"
        />
      </g>
    </svg>
  );
}

/* ─── Appearance ───────────────────────────────────────────────────────────── */
export function AppearanceIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" d="M12 2a10 10 0 1 0 0 20A10 10 0 0 0 12 2ZM4 12a8 8 0 0 1 8-8v16a8 8 0 0 1-8-8Z" clipRule="evenodd" />
    </svg>
  );
}

/* ─── Accessibility ────────────────────────────────────────────────────────── */
export function AccessibilityIcon({ className, width = 24, height = 24 }: IconProps) {
  // Universal accessibility symbol: a filled disc with a person (round head,
  // arms spread, legs apart) cut out via the even-odd rule, so the figure stays
  // transparent on any background (grey nav row, related-settings card, …).
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2Zm0 3.75a1.75 1.75 0 1 1 0 3.5 1.75 1.75 0 0 1 0-3.5Zm5.23 3.73a.85.85 0 0 1 .41 1.65c-1.1.27-2.25.45-3.43.54l-.21.02v1.3l1.34 4.04a.85.85 0 0 1-1.61.54L12 14.7l-1.13 2.86a.85.85 0 0 1-1.61-.54l1.34-4.04v-1.3l-.21-.02a17.6 17.6 0 0 1-3.43-.54.85.85 0 1 1 .41-1.65c1.66.42 3.42.64 5.23.64s3.57-.22 5.23-.64a.85.85 0 0 1 .2-.02Z"
      />
    </svg>
  );
}

/* ─── Voice / Audio ────────────────────────────────────────────────────────── */
export function VoiceIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
      <path d="M19 11a1 1 0 1 0-2 0 5 5 0 0 1-10 0 1 1 0 1 0-2 0 7 7 0 0 0 6 6.93V20H9a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2h-2v-2.07A7 7 0 0 0 19 11Z" />
    </svg>
  );
}

/* ─── Video ────────────────────────────────────────────────────────────────── */
export function VideoIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" d="M3 6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2.22l3.6 2.7A1 1 0 0 0 22 15.5v-7a1 1 0 0 0-1.6-.8L17 10.22V8a2 2 0 0 0-2-2H3Z" clipRule="evenodd" />
    </svg>
  );
}

/* ─── Text / Chat ──────────────────────────────────────────────────────────── */
export function ChatIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 22a10 10 0 1 0-8.45-4.64c.13.19.11.44-.04.61l-2.06 2.37A1 1 0 0 0 2.2 22H12Z" />
    </svg>
  );
}

/* ─── Keybinds ─────────────────────────────────────────────────────────────── */
export function KeybindsIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" d="M4 4a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h16a3 3 0 0 0 3-3V7a3 3 0 0 0-3-3H4Zm0 3h3v2H4V7Zm0 4h3v2H4v-2Zm4-4h3v2H8V7Zm4 0h3v2h-3V7Zm3 0h3v2h-3V7Zm-7 4h3v2H8v-2Zm4 0h3v2h-3v-2Zm3 0h3v2h-3v-2Zm-11 4h7v2H4v-2Zm8 0h8v2h-8v-2Z" clipRule="evenodd" />
    </svg>
  );
}

/* ─── Eye / Show ───────────────────────────────────────────────────────────── */
export function EyeIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M15.56 11.77c.2-.1.44.02.44.23a4 4 0 1 1-4-4c.21 0 .33.25.23.44a2.5 2.5 0 0 0 3.32 3.32Z" />
      <path fillRule="evenodd" d="M22.89 11.7c.07.2.07.4 0 .6C22.27 13.9 19.1 21 12 21c-7.11 0-10.27-7.11-10.89-8.7a.83.83 0 0 1 0-.6C1.73 10.1 4.9 3 12 3c7.11 0 10.27 7.11 10.89 8.7Zm-4.5-3.62A15.11 15.11 0 0 1 20.85 12c-.38.88-1.18 2.47-2.46 3.92C16.87 17.62 14.8 19 12 19c-2.8 0-4.87-1.38-6.39-3.08A15.11 15.11 0 0 1 3.15 12c.38-.88 1.18-2.47 2.46-3.92C7.13 6.38 9.2 5 12 5c2.8 0 4.87 1.38 6.39 3.08Z" clipRule="evenodd" />
    </svg>
  );
}

/** Eye crossed out by a diagonal slash — Discord's "Ignore" / hidden glyph. */
export function EyeSlashIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor" aria-hidden="true">
      <path d="M15.56 11.77c.2-.1.44.02.44.23a4 4 0 1 1-4-4c.21 0 .33.25.23.44a2.5 2.5 0 0 0 3.32 3.32Z" />
      <path fillRule="evenodd" d="M22.89 11.7c.07.2.07.4 0 .6C22.27 13.9 19.1 21 12 21c-7.11 0-10.27-7.11-10.89-8.7a.83.83 0 0 1 0-.6C1.73 10.1 4.9 3 12 3c7.11 0 10.27 7.11 10.89 8.7Zm-4.5-3.62A15.11 15.11 0 0 1 20.85 12c-.38.88-1.18 2.47-2.46 3.92C16.87 17.62 14.8 19 12 19c-2.8 0-4.87-1.38-6.39-3.08A15.11 15.11 0 0 1 3.15 12c.38-.88 1.18-2.47 2.46-3.92C7.13 6.38 9.2 5 12 5c2.8 0 4.87 1.38 6.39 3.08Z" clipRule="evenodd" />
      <path d="M4.05 2.64a1 1 0 0 0-1.41 1.41l17.3 17.3a1 1 0 0 0 1.42-1.41L4.05 2.64Z" />
    </svg>
  );
}

/* ─── Block / Circle-slash ─────────────────────────────────────────────────── */
export function BlockIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" d="M12 2a10 10 0 1 0 0 20A10 10 0 0 0 12 2ZM4 12a8 8 0 0 1 11.32-7.27l-10.6 10.59A7.97 7.97 0 0 1 4 12Zm3.68 6.27 10.6-10.6A8 8 0 0 1 8.68 18.27Z" clipRule="evenodd" />
    </svg>
  );
}

/* ─── Language / Globe ─────────────────────────────────────────────────────── */
export function LanguageIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" d="M12 1a11 11 0 1 0 0 22A11 11 0 0 0 12 1ZM3 12a9 9 0 0 1 .13-1.5h3.37c-.07.5-.1 1-.1 1.5s.03 1 .1 1.5H3.13A9 9 0 0 1 3 12Zm.65-3.5h2.97A12.3 12.3 0 0 1 8 5.3a9.04 9.04 0 0 0-4.35 3.2ZM8.65 10.5c-.09.49-.15.99-.15 1.5s.06 1.01.15 1.5h6.7c.09-.49.15-.99.15-1.5s-.06-1.01-.15-1.5H8.65ZM12 4.6c-.44.5-1.14 1.82-1.57 3.9h3.14C13.14 6.42 12.44 5.1 12 4.6Zm0 14.8c-.44-.5-1.14-1.82-1.57-3.9h3.14c-.43 2.08-1.13 3.4-1.57 3.9Zm4-11.9a9.04 9.04 0 0 0-4.35-3.2 12.3 12.3 0 0 1 1.38 3.2H16ZM20.35 8.5h-2.97a12.3 12.3 0 0 0-1.38-3.2 9.04 9.04 0 0 1 4.35 3.2ZM20.87 10.5h-3.37c.07.5.1 1 .1 1.5s-.03 1-.1 1.5h3.37A9 9 0 0 0 21 12a9 9 0 0 0-.13-1.5ZM16 15.5h2.97a9.04 9.04 0 0 1-4.35 3.2A12.3 12.3 0 0 0 16 15.5ZM8 15.5H5.03a9.04 9.04 0 0 0 4.35 3.2A12.3 12.3 0 0 1 8 15.5Z" clipRule="evenodd" />
    </svg>
  );
}

/* ─── Upload image (photo + plus badge) ─────────────────────────────────────── */
export function UploadImageIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <rect x="1" y="3" width="17" height="13" rx="2" stroke="currentColor" strokeWidth="1.5"/>
      <path d="M1 12l4-4 4 4 3-3 6 5" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"/>
      <circle cx="19" cy="17" r="4.5" fill="currentColor"/>
      <path d="M19 14.5v5M16.5 17h5" stroke="white" strokeWidth="1.5" strokeLinecap="round"/>
    </svg>
  );
}

/* ─── Hashtag (text channel) ───────────────────────────────────────────────── */
export function HashtagIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" clipRule="evenodd" d="M10.99 3.16A1 1 0 1 0 9 2.84L8.15 8H4a1 1 0 0 0 0 2h3.82l-.67 4H3a1 1 0 1 0 0 2h3.82l-.8 4.84a1 1 0 0 0 1.97.32L8.85 16h4.97l-.8 4.84a1 1 0 0 0 1.97.32l.86-5.16H20a1 1 0 1 0 0-2h-3.82l.67-4H21a1 1 0 1 0 0-2h-3.82l.8-4.84a1 1 0 1 0-1.97-.32L15.15 8h-4.97l.81-4.84ZM14.15 14l.67-4H9.85l-.67 4h4.97Z" />
    </svg>
  );
}

/* ─── Folder (channel category / "Text Channels" label) ────────────────────── */
export function FolderIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M2 5a3 3 0 0 1 3-3h3.93a2 2 0 0 1 1.66.9L12 5h7a3 3 0 0 1 3 3v11a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V5Z" />
    </svg>
  );
}

/* ─── Voice channel (speaker) ──────────────────────────────────────────────── */
export function VolumeIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M11.38 3.01a1 1 0 0 1 .62.92v16.14a1 1 0 0 1-1.62.78L5.13 17H3a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h2.13l5.25-4.85a1 1 0 0 1 1-.29Z" />
      <path d="M14.99 8.07a1 1 0 0 1 1.4-.18 5 5 0 0 1 0 8.22 1 1 0 1 1-1.22-1.58 3 3 0 0 0 0-5.06 1 1 0 0 1-.18-1.4Z" />
      <path d="M16.92 4.7a1 1 0 0 1 1.38-.3 9 9 0 0 1 0 15.2 1 1 0 0 1-1.08-1.68 7 7 0 0 0 0-11.84 1 1 0 0 1-.3-1.38Z" />
    </svg>
  );
}

/* ─── Announcement channel (megaphone) ─────────────────────────────────────── */
export function AnnouncementIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M19.56 2a3 3 0 0 0-2.46 1.28 3.85 3.85 0 0 1-1.86 1.42l-8.9 3.18a.5.5 0 0 0-.34.47v10.09a3 3 0 0 0 2.27 2.9l.62.16c1.57.4 3.15-.56 3.55-2.12a.92.92 0 0 1 1.23-.63l2.36.94c.42.27.79.62 1.07 1.03A3 3 0 0 0 19.56 22h.94c.83 0 1.5-.67 1.5-1.5v-17c0-.83-.67-1.5-1.5-1.5h-.94Zm-8.53 15.8L8 16.7v1.73a1 1 0 0 0 .76.97l.62.15c.5.13 1-.17 1.12-.67.1-.41.29-.78.53-1.1Z"
      />
      <path d="M2 10c0-1.1.9-2 2-2h.5c.28 0 .5.22.5.5v7a.5.5 0 0 1-.5.5H4a2 2 0 0 1-2-2v-4Z" />
    </svg>
  );
}

/* ─── Stage channel (broadcast) ────────────────────────────────────────────── */
export function StageIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M19.61 18.25a1.08 1.08 0 0 1-.07-1.33 9 9 0 1 0-15.07 0c.26.42.25.96-.07 1.33l-.01.02c-.42.49-1.17.45-1.52-.08a11 11 0 1 1 18.27 0c-.35.53-1.1.57-1.52.08l-.01-.02ZM16.21 15.39c.43.43 1.15.38 1.45-.16a6 6 0 1 0-11.33 0c.3.54 1.01.59 1.45.16.33-.33.38-.85.16-1.27a4 4 0 1 1 7.07-.01c-.23.42-.18.94.15 1.27ZM15 11a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM10.87 15h2.26c.97 0 1.77.78 1.85 1.74l.5 5.76H8.5l.51-5.76A1.86 1.86 0 0 1 10.87 15Z"
      />
    </svg>
  );
}

/* ─── Forum channel ────────────────────────────────────────────────────────── */
export function ForumIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5 3a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h2v3a1 1 0 0 0 1.7.7L12.43 17H17a3 3 0 0 0 3-3V6a3 3 0 0 0-3-3H5Zm1 5a1 1 0 0 1 1-1h8a1 1 0 1 1 0 2H7a1 1 0 0 1-1-1Zm1 3a1 1 0 1 0 0 2h5a1 1 0 1 0 0-2H7Z"
      />
      <path d="M20.66 6.5A2.99 2.99 0 0 1 22 9v8a3 3 0 0 1-3 3h-.5v2.5a1 1 0 0 1-1.7.7L14.6 21H10a3 3 0 0 1-2.5-1.34h7.1l2.3 2.3V19.5h2.1a1.4 1.4 0 0 0 1.4-1.4V9c0-.94-.42-1.78-1.08-2.34l.34-.16Z" />
    </svg>
  );
}

/* ─── Members (open member-list panel) ─────────────────────────────────────── */
export function MembersIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" d="M14.5 8a3 3 0 1 0-2.7-4.3c-.2.4.06.86.44 1.12a5 5 0 0 1 2.14 3.08c.01.06.06.1.12.1ZM18.44 17.27c.15.43.54.73 1 .73h1.06c.83 0 1.5-.67 1.5-1.5a7.5 7.5 0 0 0-6.5-7.43c-.55-.08-.99.38-1.1.92-.06.3-.15.6-.26.87-.23.58-.05 1.3.47 1.63a9.53 9.53 0 0 1 3.83 4.78ZM12.5 9a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM2 20.5a7.5 7.5 0 0 1 15 0c0 .83-.67 1.5-1.5 1.5a.2.2 0 0 1-.2-.16c-.2-.96-.56-1.87-.88-2.54-.1-.23-.42-.15-.42.1v2.1a.5.5 0 0 1-.5.5h-8a.5.5 0 0 1-.5-.5v-2.1c0-.25-.31-.33-.42-.1-.32.67-.67 1.58-.88 2.54a.2.2 0 0 1-.2.16A1.5 1.5 0 0 1 2 20.5Z" />
    </svg>
  );
}

/* ─── @ (mentions: filter row) ──────────────────────────────────────────────── */
export function AtIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" d="M12 2a10 10 0 1 0 5.93 18.06 1 1 0 1 0-1.18-1.61A8 8 0 1 1 20 12v.5a1.5 1.5 0 1 1-3 0V8a1 1 0 1 0-2 0v.5A4 4 0 1 0 16 14a3.5 3.5 0 0 0 6 2.5V12A10 10 0 0 0 12 2Zm0 12a2 2 0 1 1 0-4 2 2 0 0 1 0 4Z" />
    </svg>
  );
}

/* ─── Paperclip (has: filter row) ───────────────────────────────────────────── */
export function PaperclipIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" d="M20.49 7.52a4.86 4.86 0 0 0-6.87-6.87L4.5 9.78A1 1 0 1 0 5.9 11.2L15.04 2.06a2.86 2.86 0 0 1 4.04 4.04L8.95 16.24a1.5 1.5 0 0 1-2.12-2.12l8.5-8.5A1 1 0 0 0 13.92 4.2l-8.5 8.5a3.5 3.5 0 0 0 4.95 4.95l10.13-10.13Z" />
      <path fill="currentColor" d="M11.05 15.15a1 1 0 0 1 1.41 0L13.5 16.2l1.04-1.05a1 1 0 1 1 1.41 1.41l-1.04 1.05 1.04 1.04a1 1 0 0 1-1.41 1.42L13.5 19.02l-1.04 1.04a1 1 0 1 1-1.41-1.42l1.04-1.04-1.04-1.05a1 1 0 0 1 0-1.4Z" opacity="0" />
    </svg>
  );
}

/* ─── Sliders (More filters row) ────────────────────────────────────────────── */
export function SlidersIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" d="M3 6a1 1 0 0 1 1-1h7a1 1 0 1 1 0 2H4a1 1 0 0 1-1-1ZM14 6a1 1 0 0 1 1-1h5a1 1 0 1 1 0 2h-5a1 1 0 0 1-1-1ZM3 12a1 1 0 0 1 1-1h5a1 1 0 1 1 0 2H4a1 1 0 0 1-1-1ZM12 12a1 1 0 0 1 1-1h7a1 1 0 1 1 0 2h-7a1 1 0 0 1-1-1ZM3 18a1 1 0 0 1 1-1h11a1 1 0 1 1 0 2H4a1 1 0 0 1-1-1ZM18 18a1 1 0 0 1 1-1h1a1 1 0 1 1 0 2h-1a1 1 0 0 1-1-1Z" />
      <circle cx="12" cy="6" r="2" fill="currentColor" />
      <circle cx="10" cy="12" r="2" fill="currentColor" />
      <circle cx="17" cy="18" r="2" fill="currentColor" />
    </svg>
  );
}

/* ─── Speaker (has: sound option) ───────────────────────────────────────────── */
export function SoundIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" d="M12 3a1 1 0 0 0-1.7-.71L6.6 6H3a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3.59l3.7 3.71A1 1 0 0 0 12 21V3ZM16.5 12a4.5 4.5 0 0 0-2.04-3.76 1 1 0 1 1 1.08-1.68A6.5 6.5 0 0 1 18.5 12c0 2.27-1.16 4.27-2.92 5.44a1 1 0 1 1-1.1-1.67A4.5 4.5 0 0 0 16.5 12Z" />
    </svg>
  );
}

/* SpeakMessageIcon moved to ./SpeakIcons and re-exported at the top of this file. */

/* ─── Sort (search results pane header) ─────────────────────────────────────── */
export function SortIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" d="M3 7a1 1 0 0 0 1 1h12a1 1 0 0 0 0-2H4a1 1 0 0 0-1 1ZM3 12a1 1 0 0 1 1-1h7a1 1 0 1 1 0 2H4a1 1 0 0 1-1-1ZM4 16a1 1 0 1 0 0 2h2a1 1 0 1 0 0-2H4Z" />
      <path fill="currentColor" d="M19 4a1 1 0 0 1 1 1v12.59l1.3-1.3a1 1 0 0 1 1.4 1.42l-3 3a1 1 0 0 1-1.4 0l-3-3a1 1 0 1 1 1.4-1.42l1.3 1.3V5a1 1 0 0 1 1-1Z" />
    </svg>
  );
}

/* ─── Embed (has: embed option) ─────────────────────────────────────────────── */
export function EmbedIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <rect x="3" y="3" width="18" height="18" rx="3" stroke="currentColor" strokeWidth="2" fill="none" />
      <path fill="currentColor" d="M7 8h6v2H7zM7 12h10v2H7zM7 16h7v2H7z" />
    </svg>
  );
}

/* ─── Default user avatar silhouette ────────────────────────────────────────── */
export function DefaultAvatarIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM12 14c-5.33 0-8 2.67-8 4v1a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-1c0-1.33-2.67-4-8-4Z" />
    </svg>
  );
}

/* ─── Calendar (Events) ────────────────────────────────────────────────────── */
export function CalendarIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" d="M7 1a1 1 0 0 1 1 1v.75c0 .14.11.25.25.25h7.5c.14 0 .25-.11.25-.25V2a1 1 0 1 1 2 0v.75c0 .14.11.25.25.25H19a3 3 0 0 1 3 3 1 1 0 0 1-1 1H3a1 1 0 0 1-1-1 3 3 0 0 1 3-3h.75c.14 0 .25-.11.25-.25V2a1 1 0 0 1 1-1Z" />
      <path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d="M2 10a1 1 0 0 1 1-1h18a1 1 0 0 1 1 1v9a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3v-9Zm3.5 2a.5.5 0 0 0-.5.5v3c0 .28.22.5.5.5h3a.5.5 0 0 0 .5-.5v-3a.5.5 0 0 0-.5-.5h-3Z" />
    </svg>
  );
}

/* ─── GIF library circle icon ───────────────────────────────────────────────── */
export function GifCircleIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <circle cx="12" cy="12" r="11" stroke="currentColor" strokeWidth="1.5" fill="none"/>
      <text x="12" y="16" textAnchor="middle" fontSize="8" fontWeight="700" fontFamily="sans-serif" fill="currentColor">GIF</text>
    </svg>
  );
}

/* ─── Boost (Server Boosts) ────────────────────────────────────────────────── */
export function BoostIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" d="M11.47 6.55a.75.75 0 0 1 1.06 0l2.2 2.14c.14.14.23.34.23.55v5.52c0 .21-.09.4-.23.55l-2.2 2.14a.75.75 0 0 1-1.06 0l-2.2-2.14a.77.77 0 0 1-.23-.55V9.24c0-.21.09-.41.23-.55l2.2-2.14Z" />
      <path fill="currentColor" fillRule="evenodd" clipRule="evenodd" d="M10.95 1.43a1.5 1.5 0 0 1 2.1 0l5.49 5.33c.3.29.46.68.46 1.1v8.44c-.04.35-.2.69-.46.94l-5.49 5.33-.11.1a1.5 1.5 0 0 1-2-.1l-5.48-5.33c-.3-.29-.46-.68-.46-1.1V7.86c0-.42.17-.81.46-1.1l5.49-5.33ZM7.29 7.76c-.2.2-.3.46-.3.73v7.02c0 .27.1.54.3.73l4 3.9a1 1 0 0 0 1.41 0l4-3.9c.2-.2.31-.46.31-.73V8.49c0-.27-.1-.54-.3-.73l-4-3.9a1 1 0 0 0-1.41 0l-4 3.9Z" />
    </svg>
  );
}

/* ─── Invite person (add member — header + channel hover) ──────────────────── */
export function InvitePersonIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" d="M19 14a1 1 0 0 1 1 1v3h3a1 1 0 0 1 0 2h-3v3a1 1 0 0 1-2 0v-3h-3a1 1 0 1 1 0-2h3v-3a1 1 0 0 1 1-1Z" />
      <path fill="currentColor" d="M16.83 12.93c.26-.27.26-.75-.08-.92A9.5 9.5 0 0 0 12.47 11h-.94A9.53 9.53 0 0 0 2 20.53c0 .81.66 1.47 1.47 1.47h.22c.24 0 .44-.17.5-.4.29-1.12.84-2.17 1.32-2.91.14-.21.43-.1.4.15l-.26 2.61c-.02.3.2.55.5.55h7.64c.12 0 .17-.31.06-.36C12.82 21.14 12 20.22 12 19a3 3 0 0 1 3-3h.5a.5.5 0 0 0 .5-.5V15c0-.8.31-1.53.83-2.07ZM12 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
    </svg>
  );
}

/* ─── Pending Friend Request (person + clock) ──────────────────────────────── */
export function PendingFriendIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" d="M16.83 12.93c.26-.27.26-.75-.08-.92A9.5 9.5 0 0 0 12.47 11h-.94A9.53 9.53 0 0 0 2 20.53c0 .81.66 1.47 1.47 1.47h.22c.24 0 .44-.17.5-.4.29-1.12.84-2.17 1.32-2.91.14-.21.43-.1.4.15l-.26 2.61c-.02.3.2.55.5.55h7.64c.12 0 .17-.31.06-.36C12.82 21.14 12 20.22 12 19a3 3 0 0 1 3-3h.5a.5.5 0 0 0 .5-.5V15c0-.8.31-1.53.83-2.07ZM12 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
      <path fill="currentColor" d="M19 13a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm.75 4.8V15.5a.75.75 0 0 0-1.5 0v2.5c0 .2.08.39.22.53l1.5 1.5a.75.75 0 0 0 1.06-1.06l-1.28-1.17Z" />
    </svg>
  );
}

/* ─── Camera (server-icon upload placeholder) ──────────────────────────────── */
export function CameraIcon({ className, width = 48, height = 48 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path
        d="M9.5 3.5l-1.2 1.5H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.3l-1.2-1.5h-5ZM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8Z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* ─── Threads (channel header) ─────────────────────────────────────────────── */
export function ThreadsIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" d="M12 2.81a1 1 0 0 1 0-1.41l.36-.36a1 1 0 0 1 1.41 0l9.2 9.2a1 1 0 0 1 0 1.4l-.7.7a1 1 0 0 1-1.3.13l-9.54-6.72a1 1 0 0 1-.08-1.58l1-1L12 2.8ZM12 21.2a1 1 0 0 1 0 1.41l-.35.35a1 1 0 0 1-1.41 0l-9.2-9.19a1 1 0 0 1 0-1.41l.7-.7a1 1 0 0 1 1.3-.12l9.54 6.72a1 1 0 0 1 .07 1.58l-1 1 .35.36ZM15.66 16.8a1 1 0 0 1-1.38.28l-8.49-5.66A1 1 0 1 1 6.9 9.76l8.49 5.65a1 1 0 0 1 .27 1.39ZM17.1 14.25a1 1 0 1 0 1.11-1.66L9.73 6.93a1 1 0 0 0-1.11 1.66l8.49 5.66Z" />
    </svg>
  );
}

/* ─── Notification Settings (bell) ─────────────────────────────────────────── */
export function NotificationSettingsIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path fill="currentColor" d="M9.7 2.89c.18-.07.32-.24.37-.43a2 2 0 0 1 3.86 0c.05.2.19.36.38.43A7 7 0 0 1 19 9.5v2.09c0 .12.05.24.13.33l1.1 1.22a3 3 0 0 1 .77 2.01v.28c0 .67-.34 1.29-.95 1.56-1.31.6-4 1.51-8.05 1.51-4.05 0-6.74-.91-8.05-1.5-.61-.28-.95-.9-.95-1.57v-.28a3 3 0 0 1 .77-2l1.1-1.23a.5.5 0 0 0 .13-.33V9.5a7 7 0 0 1 4.7-6.61ZM9.18 19.84A.16.16 0 0 0 9 20a3 3 0 1 0 6 0c0-.1-.09-.17-.18-.16a24.86 24.86 0 0 1-5.64 0Z" />
    </svg>
  );
}

/* ─── Pin ──────────────────────────────────────────────────────────────────── */
export function PinIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M19.38 11.38a3 3 0 0 0 2.16.62l.06-.01a.5.5 0 0 0 .3-.85l-9.04-9.04a.5.5 0 0 0-.85.3l-.01.06a3 3 0 0 0 .62 2.16l.34.45-3.7 2.05a3 3 0 0 1-2.4.27 1 1 0 0 0-1 .25l-.7.7a1 1 0 0 0 0 1.42l3.16 3.16-4.6 4.6a1 1 0 1 0 1.42 1.42l4.6-4.6 3.16 3.16a1 1 0 0 0 1.42 0l.7-.7a1 1 0 0 0 .25-1 3 3 0 0 1 .27-2.4l2.05-3.7.45.34Z" />
    </svg>
  );
}

/* ─── Reply ────────────────────────────────────────────────────────────────── */
export function ReplyIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" clipRule="evenodd" d="M10 8.26V4a1 1 0 0 0-1.7-.72l-7 7a1 1 0 0 0 0 1.44l7 7A1 1 0 0 0 10 18v-4.22c4.46.33 7 2.42 8.3 5.04.46.93 1.7.55 1.7-.5C20 11.5 15.5 8.7 10 8.26Z" />
    </svg>
  );
}

/* ─── Forward ──────────────────────────────────────────────────────────────── */
export function ForwardIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" clipRule="evenodd" d="M14 8.26V4a1 1 0 0 1 1.7-.72l7 7a1 1 0 0 1 0 1.44l-7 7A1 1 0 0 1 14 18v-4.22c-4.46.33-7 2.42-8.3 5.04-.46.93-1.7.55-1.7-.5C4 11.5 8.5 8.7 14 8.26Z" />
    </svg>
  );
}

/* ─── More (horizontal ellipsis) ─────────────────────────────────────────────── */
export function MoreIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M7 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm7 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm5 2a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />
    </svg>
  );
}

/* ─── Mod View (crossed swords) ───────────────────────────────────────── */
export function ModViewIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 16 16" width={width} height={height} fill="currentColor">
      <path d="M8 6.66659C9.47275 6.66659 10.6667 5.47268 10.6667 3.99992C10.6667 2.52716 9.47275 1.33325 8 1.33325C6.52724 1.33325 5.33333 2.52716 5.33333 3.99992C5.33333 5.47268 6.52724 6.66659 8 6.66659Z" />
      <path d="M7.67717 7.33325C4.16709 7.33325 1.32161 10.1787 1.32161 13.6888C1.32161 14.2288 1.75938 14.6666 2.29939 14.6666H2.44652C2.60638 14.6666 2.74261 14.5527 2.78231 14.3979C2.97253 13.656 3.34264 12.9517 3.66169 12.4585C3.75185 12.3191 3.94872 12.3955 3.9322 12.5607L3.75826 14.3001C3.73864 14.4963 3.89273 14.6666 4.08994 14.6666H10.1602C9.75 13.8828 9.74609 12.9922 9.71094 12.7266V12.0664C9.71094 11.8086 9.84375 11.2539 10.2109 10.9648C10.4926 10.7431 10.9084 10.4775 11.1914 10.2969C11.0898 10.3555 11.3419 10.2008 11.1914 10.2969C11.3906 10.168 11.8047 9.91016 12.0234 9.78516C12.4023 9.58594 12.5625 9.5 13.082 9.5C12.2578 8.48047 10.4879 7.33325 8.29939 7.33325H7.67717Z" />
      <path fillRule="evenodd" clipRule="evenodd" d="M11.0366 11.5588C10.8379 11.6803 10.7166 11.8965 10.7166 12.1294V12.7063C10.7166 14.1173 11.5476 15.396 12.8371 15.9691C12.9294 16.0102 13.0348 16.0102 13.1271 15.9691C14.4166 15.396 15.2476 14.1173 15.2476 12.7063V12.1294C15.2476 11.8965 15.1263 11.6803 14.9275 11.5588L13.3759 10.6106C13.1341 10.4628 12.8301 10.4628 12.5883 10.6106L11.0366 11.5588ZM11.4718 12.1779L12.9821 11.2549V13.2647H11.5276C11.4909 13.0831 11.4718 12.8962 11.4718 12.7063V12.1779ZM12.9821 15.201L12.9821 13.2647H14.4366C14.2698 14.0894 13.7393 14.805 12.9821 15.201Z" />
    </svg>
  );
}

/* ─── Add Note (notepad + small plus glyph in the bottom-right) ────────── */
export function AddNoteIcon({ className, width = 16, height = 16 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5 2a3 3 0 0 0-3 3v14a3 3 0 0 0 3 3h9c.1 0 .12-.11.04-.15a3 3 0 0 1-2.03-3.16c.04-.34-.2-.69-.55-.69H6a1 1 0 1 1 0-2h9.5a.5.5 0 0 0 .5-.5V15a3 3 0 0 1 .19-1.05c.15-.4-.11-.95-.54-.95H6a1 1 0 1 1 0-2h12a1 1 0 0 1 .88.52c.13.24.35.48.62.52A3 3 0 0 1 21.83 14v.02c.02.06.17.05.17-.02V5a3 3 0 0 0-3-3H5Zm1 4a1 1 0 0 0 0 2h5a1 1 0 1 0 0-2H6Z"
      />
      <path d="M19 14a1 1 0 0 1 1 1v3h3a1 1 0 1 1 0 2h-3v3a1 1 0 1 1-2 0v-3h-3a1 1 0 1 1 0-2h3v-3a1 1 0 0 1 1-1Z" />
    </svg>
  );
}

/* ─── Add reaction (smiley with plus) ────────────────────────────────────────── */
export function AddReactionIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M19 3V1h2v2h2v2h-2v2h-2V5h-2V3h2Z" />
      <path d="M9 11a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm6 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm-6.6 3.1a1 1 0 0 1 1.4.32 3.1 3.1 0 0 0 5.4 0 1 1 0 1 1 1.72 1.02 5.1 5.1 0 0 1-8.84 0 1 1 0 0 1 .32-1.34Z" />
      <path d="M12 2c.7 0 1.38.07 2.04.2a1 1 0 0 1-.4 1.96A8 8 0 1 0 19.84 10a1 1 0 0 1 1.96-.4A10 10 0 1 1 12 2Z" />
    </svg>
  );
}

/* ─── Trash / delete ─────────────────────────────────────────────────────────── */
export function TrashIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M14.25 1c.41 0 .75.34.75.75V3h5.25c.41 0 .75.34.75.75v.5c0 .41-.34.75-.75.75H3.75A.75.75 0 0 1 3 4.25v-.5c0-.41.34-.75.75-.75H9V1.75c0-.41.34-.75.75-.75h4.5Z" />
      <path fillRule="evenodd" clipRule="evenodd" d="M5.06 7a1 1 0 0 0-1 1.06l.76 12.13a3 3 0 0 0 3 2.81h8.36a3 3 0 0 0 3-2.81L19.94 8a1 1 0 0 0-1-1.06H5.06ZM10 18v-7a1 1 0 1 0-2 0v7a1 1 0 1 0 2 0Zm6 0v-7a1 1 0 1 0-2 0v7a1 1 0 1 0 2 0Z" />
    </svg>
  );
}

/* ─── Poll ─────────────────────────────────────────────────────────────────── */
export function PollIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M2 5c0-1.1.9-2 2-2h16a2 2 0 1 1 0 4H4a2 2 0 0 1-2-2ZM2 12c0-1.1.9-2 2-2h6a2 2 0 1 1 0 4H4a2 2 0 0 1-2-2ZM4 17a2 2 0 1 0 0 4h12a2 2 0 1 0 0-4H4Z" />
    </svg>
  );
}

/* ─── File / attachment ──────────────────────────────────────────────────────── */
export function FileIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" clipRule="evenodd" d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-7-7Zm0 2.5L17.5 9H14a1 1 0 0 1-1-1V4.5Z" />
    </svg>
  );
}

/* ─── NSFW warning triangle (channel badge) ──────────────────────────────────── */
export function NsfwBadgeIcon({ className, width = 12, height = 12 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" clipRule="evenodd" d="M10.27 3.06a2 2 0 0 1 3.46 0l8.27 14.5A2 2 0 0 1 20.27 20.5H3.73a2 2 0 0 1-1.73-2.94l8.27-14.5ZM12 8a1 1 0 0 1 1 1v4a1 1 0 1 1-2 0V9a1 1 0 0 1 1-1Zm0 9.5a1.25 1.25 0 1 0 0-2.5 1.25 1.25 0 0 0 0 2.5Z" />
    </svg>
  );
}

/* ─── GIF (composer "Open GIF picker" — filled rounded square with "GIF"
 * text cut out via an SVG mask, mirroring Discord's actual icon. The mask
 * approach yields crisp, well-kerned letters at any size — hand-drawn paths
 * were brittle at 20px render size (the F merged with the right edge, the G
 * lost its tongue). The mask id uses `useId` for collision-safety across
 * multiple icon instances. ──────────────────────────────────────────────── */
export function GifIcon({ className, width = 24, height = 24 }: IconProps) {
  const id = useId();
  const maskId = `gif-mask-${id}`;
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <defs>
        <mask id={maskId}>
          <rect width="24" height="24" fill="white" />
          <text
            x="12"
            y="15.5"
            textAnchor="middle"
            fontSize="8.5"
            fontWeight="900"
            fontFamily="ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif"
            fill="black"
            letterSpacing="-0.3"
          >
            GIF
          </text>
        </mask>
      </defs>
      <rect x="2" y="4" width="20" height="16" rx="3" mask={`url(#${maskId})`} />
    </svg>
  );
}

/* ─── Sticker (composer "Open sticker picker" — rounded sq + face) ────── */
export function StickerIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      {/* Lottie-style coords centered at origin, ±10 extent. Translate to fit
        * the 0..24 viewBox. The single path combines the rounded-square body
        * with a peeled corner cutout (R6 wedge bottom-right), two eye dots,
        * and a smile arc — same compound path Discord ships in its Lottie. */}
      <g transform="translate(12 12)">
        <path fillRule="evenodd" clipRule="evenodd" d="M-6,-10 H6 C8.209,-10 10,-8.209 10,-6 V1.5 C10,1.776 9.776,2 9.5,2 H7 C4.239,2 2,4.239 2,7 V9.5 C2,9.776 1.776,10 1.5,10 H-6 C-8.209,10 -10,8.209 -10,6 V-6 C-10,-8.209 -8.209,-10 -6,-10 Z M9.659,4 C9.692,4 9.714,4.034 9.7,4.064 C9.555,4.363 9.36,4.64 9.121,4.879 L4.879,9.121 C4.64,9.36 4.363,9.555 4.064,9.7 C4.034,9.714 4,9.692 4,9.659 V7 C4,5.343 5.343,4 7,4 H9.659 Z M-5.5,-2 C-4.672,-2 -4,-2.672 -4,-3.5 C-4,-4.328 -4.672,-5 -5.5,-5 C-6.328,-5 -7,-4.328 -7,-3.5 C-7,-2.672 -6.328,-2 -5.5,-2 Z M7,-3.5 C7,-4.328 6.328,-5 5.5,-5 C4.672,-5 4,-4.328 4,-3.5 C4,-2.672 4.672,-2 5.5,-2 C6.328,-2 7,-2.672 7,-3.5 Z M-2.911,-0.556 C-3.218,-1.015 -3.84,-1.138 -4.299,-0.831 C-4.758,-0.524 -4.88,0.097 -4.573,0.556 C-3.588,2.027 -1.908,3 0,3 C1.908,3 3.588,2.027 4.573,0.556 C4.88,0.097 4.757,-0.524 4.298,-0.831 C3.839,-1.138 3.218,-1.015 2.911,-0.556 C2.281,0.385 1.212,1 0,1 C-1.212,1 -2.281,0.385 -2.911,-0.556 Z" />
      </g>
    </svg>
  );
}

/* ─── Apps (sparkle) ───────────────────────────────────────────────────────── */
export function AppsIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M2.06 7.61c-.25.95.31 1.92 1.26 2.18l4.3 1.15c.94.25 1.91-.31 2.17-1.26l1.15-4.3c.25-.94-.31-1.91-1.26-2.17l-4.3-1.15c-.94-.25-1.91.31-2.17 1.26l-1.15 4.3ZM12.98 7.87a2 2 0 0 0 1.75 2.95H20a2 2 0 0 0 1.76-2.95l-2.63-4.83a2 2 0 0 0-3.51 0l-2.63 4.83ZM5.86 13.27a.89.89 0 0 1 1.28 0l.75.77a.9.9 0 0 0 .54.26l1.06.12c.5.06.85.52.8 1.02l-.13 1.08c-.02.2.03.42.14.6l.56.92c.27.43.14 1-.28 1.26l-.9.58a.92.92 0 0 0-.37.48l-.36 1.02a.9.9 0 0 1-1.15.57l-1-.36a.89.89 0 0 0-.6 0l-1 .36a.9.9 0 0 1-1.15-.57l-.36-1.02a.92.92 0 0 0-.37-.48l-.9-.58a.93.93 0 0 1-.28-1.26l.56-.93c.11-.17.16-.38.14-.59l-.12-1.08c-.06-.5.3-.96.8-1.02l1.05-.12a.9.9 0 0 0 .54-.26l.75-.77ZM18.52 13.71a1.1 1.1 0 0 0-2.04 0l-.46 1.24c-.19.5-.57.88-1.07 1.07l-1.24.46a1.1 1.1 0 0 0 0 2.04l1.24.46c.5.19.88.57 1.07 1.07l.46 1.24c.35.95 1.7.95 2.04 0l.46-1.24c.19-.5.57-.88 1.07-1.07l1.24-.46a1.1 1.1 0 0 0 0-2.04l-1.24-.46a1.8 1.8 0 0 1-1.07-1.07l-.46-1.24Z" />
    </svg>
  );
}

/* ─── Send message (paper plane) ───────────────────────────────────────────── */
export function SendIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M3.4 20.4l17.45-7.48a1 1 0 0 0 0-1.84L3.4 3.6a.993.993 0 0 0-1.39.91L2 9.12c0 .5.37.93.87.99L17 12 2.87 13.88c-.5.07-.87.5-.87 1l.01 4.61c0 .71.73 1.2 1.39.91Z" />
    </svg>
  );
}

/* ─── Upload a File (file + up arrow) ──────────────────────────────────────── */
export function FileUploadIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M13.82 21.7c.17.05.14.3-.04.3H6a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4h7.5c.28 0 .5.22.5.5V5a5 5 0 0 0 5 5h2.5c.28 0 .5.22.5.5v2.3a.4.4 0 0 1-.68.27l-.2-.2a3 3 0 0 0-4.24 0l-4 4a3 3 0 0 0 0 4.25c.3.3.6.46.94.58Z" />
      <path d="M21.66 8c.03 0 .05-.03.04-.06a3 3 0 0 0-.58-.82l-4.24-4.24a3 3 0 0 0-.82-.58.04.04 0 0 0-.06.04V5a3 3 0 0 0 3 3h2.66Z" />
      <path d="M18.3 14.3a1 1 0 0 1 1.4 0l4 4a1 1 0 0 1-1.4 1.4L20 17.42V23a1 1 0 1 1-2 0v-5.59l-2.3 2.3a1 1 0 0 1-1.4-1.42l4-4Z" />
    </svg>
  );
}

/* ─── Create Thread (thread stack + plus) ──────────────────────────────────── */
export function CreateThreadIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M19 14a1 1 0 0 1 1 1v3h3a1 1 0 1 1 0 2h-3v3a1 1 0 0 1-2 0v-3h-3a1 1 0 0 1 0-2h3v-3a1 1 0 0 1 1-1ZM12 19c0-.22.03-.44.08-.66a.56.56 0 0 0-.21-.58l-8.84-6.22a1 1 0 0 0-1.3.13l-.69.69a1 1 0 0 0 0 1.41l9.2 9.2a1 1 0 0 0 1.4 0l.36-.36a1 1 0 0 0 0-1.41l-.35-.36.37-.37a.56.56 0 0 0 .12-.56A3 3 0 0 1 12 19ZM15 16h.16c.33 0 .56-.32.3-.53a.98.98 0 0 0-.07-.06L6.9 9.76a1 1 0 1 0-1.1 1.66l7.3 4.88c.17.1.39.1.56.02.4-.2.86-.32 1.34-.32ZM15.82 13.39c.25.17.6.07.77-.17.12-.17.26-.32.42-.46.29-.26.32-.76 0-.98L9.73 6.93a1 1 0 0 0-1.11 1.66l7.2 4.8ZM12 2.81a1 1 0 0 1 0-1.41l.36-.36a1 1 0 0 1 1.41 0l9.2 9.2a1 1 0 0 1 0 1.4l-.7.7a1 1 0 0 1-1.3.13l-9.54-6.72a1 1 0 0 1-.08-1.58l1-1L12 2.8Z" />
    </svg>
  );
}

/* ─── Copy ─────────────────────────────────────────────────────────────────── */
export function CopyIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M16 1H4a2 2 0 0 0-2 2v12h2V3h12V1Z" />
      <path d="M20 5H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Z" />
    </svg>
  );
}

/* ─── Join arrow (green right-pointing arrow on user_join system rows) ────── */
export function JoinArrowIcon({ className, width = 18, height = 18 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 18 18" width={width} height={height} fill="currentColor">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M3 9a.75.75 0 0 1 .75-.75h7.69l-2.72-2.72a.75.75 0 0 1 1.06-1.06l4 4a.75.75 0 0 1 0 1.06l-4 4a.75.75 0 1 1-1.06-1.06l2.72-2.72H3.75A.75.75 0 0 1 3 9Z"
      />
    </svg>
  );
}

/* ─── Channels & Roles — Discord's nav row above the category list. Hamburger
   + magnifier glyph indicates browse/filter. */
export function ChannelsRolesIcon({ className, width = 20, height = 20 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" clipRule="evenodd" d="M18.5 23c.88 0 1.7-.25 2.4-.69l1.4 1.4a1 1 0 0 0 1.4-1.42l-1.39-1.4A4.5 4.5 0 1 0 18.5 23Zm0-2a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z" />
      <path d="M3 3a1 1 0 0 0 0 2h18a1 1 0 1 0 0-2H3ZM2 8a1 1 0 0 1 1-1h18a1 1 0 1 1 0 2H3a1 1 0 0 1-1-1ZM3 11a1 1 0 1 0 0 2h11a1 1 0 1 0 0-2H3ZM2 16a1 1 0 0 1 1-1h8a1 1 0 1 1 0 2H3a1 1 0 0 1-1-1ZM3 19a1 1 0 1 0 0 2h8a1 1 0 1 0 0-2H3Z" />
    </svg>
  );
}

/* ─── Sad-pin empty-state (shown in the Pinned Messages popover when the
   channel has no pins) — Discord uses an external SVG; this is the in-house
   equivalent: a 120×120 friendly "no pins yet" pin face. `currentColor` is
   driven from the .emptyArt class (--text-muted) so the illustration reads
   clearly against the ash popover surface (--menu-bg). */
export function NoPinsIcon({ className, width = 120, height = 120 }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 120 120"
      width={width}
      height={height}
      fill="none"
      aria-hidden="true"
    >
      {/* Pin needle/cap sticking out of the top-right of the head. */}
      <path
        d="M82 26 l10 -10 a4 4 0 0 1 6 6 l-10 10 z"
        fill="currentColor"
        opacity="0.85"
      />
      <line
        x1="86"
        y1="30"
        x2="74"
        y2="42"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        opacity="0.85"
      />
      {/* Main circular pin head (filled, full opacity). */}
      <circle cx="60" cy="62" r="38" fill="currentColor" />
      {/* Face cut-outs: use the panel bg so eyes/frown read as cut-outs in
          the head, not painted-on shapes. The CSS variable resolves at paint
          time so theme switches stay consistent. */}
      <circle cx="46" cy="58" r="3.5" fill="var(--menu-bg)" />
      <circle cx="74" cy="58" r="3.5" fill="var(--menu-bg)" />
      <path
        d="M46 82 Q60 70 74 82"
        stroke="var(--menu-bg)"
        strokeWidth="3"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  );
}

/* ─── Server-owner crown (shown next to the owner's name in the member list) — */
export function OwnerCrownIcon({ className, width = 14, height = 14 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor" aria-label="Server Owner">
      <path d="M5 18a1 1 0 0 0-1 1 3 3 0 0 0 3 3h10a3 3 0 0 0 3-3 1 1 0 0 0-1-1H5ZM3.04 7.76a1 1 0 0 0-1.52 1.15l2.25 6.42a1 1 0 0 0 .94.67h14.55a1 1 0 0 0 .95-.71l1.94-6.45a1 1 0 0 0-1.55-1.1l-4.11 3-3.55-5.33.82-.82a.83.83 0 0 0 0-1.18l-1.17-1.17a.83.83 0 0 0-1.18 0l-1.17 1.17a.83.83 0 0 0 0 1.18l.82.82-3.61 5.42-4.41-3.07Z" />
    </svg>
  );
}

/* ─── Link (chain link, Copy Message Link) ────────────────────────────────── */
export function LinkIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M16.32 14.72a1 1 0 0 1 0-1.41l2.51-2.51a3.98 3.98 0 0 0-5.62-5.63l-2.52 2.51a1 1 0 0 1-1.41-1.41l2.52-2.52a5.98 5.98 0 0 1 8.45 8.46l-2.52 2.51a1 1 0 0 1-1.41 0ZM7.68 9.29a1 1 0 0 1 0 1.41l-2.52 2.51a3.98 3.98 0 1 0 5.63 5.63l2.51-2.52a1 1 0 0 1 1.42 1.42l-2.52 2.51a5.98 5.98 0 0 1-8.45-8.45l2.51-2.51a1 1 0 0 1 1.42 0Z" />
      <path d="M14.7 10.7a1 1 0 0 0-1.4-1.4l-4 4a1 1 0 1 0 1.4 1.4l4-4Z" />
    </svg>
  );
}

/* ─── Join-method category icons (Members table filter submenu) ───────────── */
/** Server Discovery — compass. */
export function CompassIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16Z" />
      <path d="m15.5 8.5-5.2 2-2.3 5.2 5.2-2 2.3-5.2ZM12 13a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z" />
    </svg>
  );
}

/** Bot Invite — robot face. */
export function BotIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 2a1 1 0 0 1 1 1v1h2a4 4 0 0 1 4 4h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-1a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1h1a4 4 0 0 1 4-4h2V3a1 1 0 0 1 1-1ZM9.5 11a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Zm5 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z" />
    </svg>
  );
}

/** Student Hub — graduation cap. */
export function StudentHubIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 3 1 9l11 6 9-4.9V17h2V9L12 3Zm0 13.5L5 12.7V15c0 1.66 3.13 3.5 7 3.5s7-1.84 7-3.5v-2.3l-7 3.8Z" />
    </svg>
  );
}

/** Linked Channel — game controller. */
export function GameControllerIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M7 6h10a5 5 0 0 1 5 5v2a4 4 0 0 1-7.2 2.4l-.4-.5a2 2 0 0 0-1.6-.9h-1.6a2 2 0 0 0-1.6.9l-.4.5A4 4 0 0 1 2 13v-2a5 5 0 0 1 5-5Zm1 3v1.5H6.5V12H8v1.5h1.5V12H11v-1.5H9.5V9H8Zm7.5 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm2 2a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z" />
    </svg>
  );
}

/** Gavel — bulk "Ban Members" action. */
export function GavelIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M1.23 21.13a1 1 0 0 1 0-1.41l7.48-7.47c.2-.2.51-.2.7 0l2.13 2.12c.2.2.2.5 0 .7l-7.48 7.48a1 1 0 0 1-1.41 0l-1.42-1.42ZM7.76 7.76l8.48 8.49a2 2 0 0 0 2.83 0l3.54-3.54a2 2 0 0 0 0-2.83l-2.94-2.94.65-.66a1 1 0 0 0 0-1.4l-1.41-1.42a1 1 0 0 0-1.41 0l-.66.65-2.72-2.71a2 2 0 0 0-2.83 0L7.76 4.93a2 2 0 0 0 0 2.83Z" />
    </svg>
  );
}

/* ─── Shield (Elevated/dangerous permission badge) ────────────────────────── */
export function ShieldElevatedIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M20.3 5.41h-.39c-.84 0-1.52-.65-1.52-1.46v-.3c0-.9-.77-1.65-1.71-1.65H7.31c-.94 0-1.71.74-1.71 1.65v.3c0 .81-.68 1.46-1.52 1.46H3.7c-.94 0-1.7.73-1.7 1.64v3.52l.01.49c.05 3.11.94 4.69 2.92 6.63C6.72 19.46 11.58 22 11.99 22c.41 0 5.27-2.54 7.06-4.31 1.98-1.95 2.92-3.53 2.92-6.63L22 7.05c0-.9-.76-1.64-1.7-1.64Zm-7.48 5.03c-.18.07-.29.25-.23.44l.6 4.65a.46.46 0 0 1-.45.51h-1.45a.46.46 0 0 1-.45-.51l.6-4.65c.05-.17-.02-.37-.19-.44a2.08 2.08 0 1 1 1.57 0Z" />
    </svg>
  );
}

/* ─── Kick member (person + remove) — Mod View action row ─────────────────── */
export function MemberKickIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M11.53 11A9.53 9.53 0 0 0 2 20.53c0 .81.66 1.47 1.47 1.47h.22c.24 0 .44-.17.5-.4.29-1.12.84-2.17 1.32-2.91.14-.21.43-.1.4.15l-.25 2.61c-.03.3.2.55.5.55h7.63c.12 0 .17-.31.06-.36C12.82 21.14 12 20.22 12 19a3 3 0 0 1 3-3h5.02c.38 0 .61-.4.4-.72A9.52 9.52 0 0 0 12.47 11h-.94ZM12 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
      <path d="M15 18a1 1 0 1 0 0 2h8a1 1 0 0 0 0-2h-8Z" />
    </svg>
  );
}

/* ─── Timeout (clock + warning) — Mod View action row ─────────────────────── */
export function TimeoutIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 23c.08 0 .14-.08.11-.16a2.88 2.88 0 0 1 .29-2.31l2.2-3.85c.18-.3-.06-.73-.3-.97l-3-3A1 1 0 0 1 11 12V5a1 1 0 1 1 2 0v6.38c0 .13.05.26.15.35l2.56 2.56c.08.08.22.08.28-.02l.36-.64a3.06 3.06 0 0 1 5.3 0l.3.54c.22.38.78.31.86-.12A11 11 0 1 0 12 23Z" />
      <path fillRule="evenodd" clipRule="evenodd" d="M18.09 14.63c.4-.7 1.43-.7 1.82 0l3.96 6.9c.38.66-.12 1.47-.91 1.47h-7.92c-.79 0-1.3-.81-.91-1.48l3.96-6.9Zm.46 1.87h.9c.3 0 .52.26.5.55l-.22 2.02c-.01.16-.17.26-.33.23a1.93 1.93 0 0 0-.8 0c-.16.03-.32-.07-.33-.23l-.21-2.02a.5.5 0 0 1 .5-.55ZM19 22a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" />
    </svg>
  );
}

/* ─── ID card (Copy User ID) — Mod View action row ────────────────────────── */
export function IdCardIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M15.3 14.48c-.46.45-1.08.67-1.86.67h-1.39V9.2h1.39c.78 0 1.4.22 1.86.67.46.45.68 1.22.68 2.31 0 1.1-.22 1.86-.68 2.31Z" />
      <path fillRule="evenodd" clipRule="evenodd" d="M5 2a3 3 0 0 0-3 3v14a3 3 0 0 0 3 3h14a3 3 0 0 0 3-3V5a3 3 0 0 0-3-3H5Zm1 15h2.04V7.34H6V17Zm4-9.66V17h3.44c1.46 0 2.6-.42 3.38-1.25.8-.83 1.2-2.02 1.2-3.58s-.4-2.75-1.2-3.58c-.79-.83-1.92-1.25-3.38-1.25H10Z" />
    </svg>
  );
}

/* ─── Mark Unread (envelope with rotating refresh badge) ──────────────────── */
export function MarkUnreadIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12.93 21.96c.25-.03.43-.23.47-.47a3 3 0 0 1 .08-.35.66.66 0 0 0-.24-.71A3 3 0 0 1 12 18v-3a3 3 0 0 1 4.35-2.68c.14.07.3.09.44.04a7 7 0 0 1 4.58.05c.3.1.63-.1.63-.41a10 10 0 1 0-18.45 5.36c.13.19.11.44-.04.61l-2.06 2.37A1 1 0 0 0 2.2 22H12c.32 0 .63-.01.93-.04Z" />
      <path d="M18 17h-1.24a3 3 0 1 1 .26 4.25 1 1 0 1 0-1.33 1.5A4.98 4.98 0 0 0 24 19a5 5 0 0 0-8-4 1 1 0 0 0-2 0v3a1 1 0 0 0 1 1h3a1 1 0 1 0 0-2Z" />
    </svg>
  );
}

/* ─── Flag (Report Message + Emoji-picker "Flags" category) ───────────────── */
export function FlagIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M3 1a1 1 0 0 1 1 1v.82l8.67-1.45A2 2 0 0 1 15 3.35v1.47l5.67-.95A2 2 0 0 1 23 5.85v7.3a2 2 0 0 1-1.67 1.98l-9 1.5a2 2 0 0 1-1.78-.6c-.2-.21-.08-.54.18-.68a5.01 5.01 0 0 0 1.94-1.94c.18-.32-.1-.66-.46-.6L4 14.18V21a1 1 0 1 1-2 0V2a1 1 0 0 1 1-1Z" />
    </svg>
  );
}

/* ─── Emoji-picker category icons (Recent + 7 emoji groups) ──────────────── */
export function ClockIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" clipRule="evenodd" d="M12 23a11 11 0 1 0 0-22 11 11 0 0 0 0 22Zm1-18a1 1 0 1 0-2 0v7c0 .27.1.52.3.7l3 3a1 1 0 0 0 1.4-1.4L13 11.58V5Z" />
    </svg>
  );
}

export function SmileyIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" clipRule="evenodd" d="M12 23a11 11 0 1 0 0-22 11 11 0 0 0 0 22ZM6.5 13a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm11 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm-9.8 1.17a1 1 0 0 1 1.39.27 3.5 3.5 0 0 0 5.82 0 1 1 0 0 1 1.66 1.12 5.5 5.5 0 0 1-9.14 0 1 1 0 0 1 .27-1.4Z" />
    </svg>
  );
}

export function LeafIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M9.8 14.6c-.45.31-.9.6-1.37.89l-.02.01-1.15.73c-.85.57-1.68 1.2-2.4 2.1a7.75 7.75 0 0 0-.7 1.03c-.39.69-.7 1.48-.94 2.42a1 1 0 0 0 1.94.49c.12-.49.26-.9.42-1.28 1.98.08 9.05-.04 12.73-5.34 3.5-5.02 2.89-10.16 2.01-13.89-.19-.81-1.26-1-1.85-.42-1.8 1.8-3.69 2.32-5.67 2.86-2.34.63-4.8 1.3-7.35 4.15a9.13 9.13 0 0 0-2.13 8.7c.9-1.11 1.92-1.88 2.84-2.48.4-.28.8-.53 1.18-.76a13.7 13.7 0 0 0 3.55-2.83 1 1 0 1 1 1.52 1.3A13.44 13.44 0 0 1 9.8 14.6Z" />
    </svg>
  );
}

export function FoodIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M7 1a1 1 0 0 0-1 1v.2c0 .79-.4 1.53-1.05 1.97A4.37 4.37 0 0 0 3 7.8V8a1 1 0 0 0 2 0v-.2c0-.79.4-1.53 1.05-1.97A4.37 4.37 0 0 0 8 2.2V2a1 1 0 0 0-1-1ZM10 3a1 1 0 1 1 2 0v.42a3.2 3.2 0 0 1-2.18 3.03A1.2 1.2 0 0 0 9 7.58V8a1 1 0 0 1-2 0v-.42c0-1.37.88-2.6 2.18-3.03.5-.16.82-.62.82-1.13V3ZM2 11a1 1 0 0 1 1-1h18a1 1 0 0 1 1 1 10 10 0 0 1-4.7 8.49.6.6 0 0 0-.3.51 2 2 0 0 1-2 2H9a2 2 0 0 1-2-2 .6.6 0 0 0-.3-.51A10 10 0 0 1 2 11ZM20.85 8.02c.16.52-.3.98-.85.98h-8c-.55 0-1.01-.46-.85-.98a4.07 4.07 0 0 1 1.31-1.84 5.23 5.23 0 0 1 1.63-.88 6.1 6.1 0 0 1 3.82 0c.61.2 1.16.5 1.63.87a4.07 4.07 0 0 1 1.3 1.85Z" />
    </svg>
  );
}

export function ActivityIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" clipRule="evenodd" d="M20.97 4.06c0 .18.08.35.24.43.55.28.9.82 1.04 1.42.3 1.24.75 3.7.75 7.09v4.91a3.09 3.09 0 0 1-5.85 1.38l-1.76-3.51a1.09 1.09 0 0 0-1.23-.55c-.57.13-1.36.27-2.16.27s-1.6-.14-2.16-.27c-.49-.11-1 .1-1.23.55l-1.76 3.51A3.09 3.09 0 0 1 1 17.91V13c0-3.38.46-5.85.75-7.1.15-.6.49-1.13 1.04-1.4a.47.47 0 0 0 .24-.44c0-.7.48-1.32 1.2-1.47l2.93-.62c.5-.1 1 .06 1.36.4.35.34.78.71 1.28.68a42.4 42.4 0 0 1 4.4 0c.5.03.93-.34 1.28-.69.35-.33.86-.5 1.36-.39l2.94.62c.7.15 1.19.78 1.19 1.47ZM20 7.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0ZM15.5 12a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM5 7a1 1 0 0 1 2 0v1h1a1 1 0 0 1 0 2H7v1a1 1 0 1 1-2 0v-1H4a1 1 0 1 1 0-2h1V7Z" />
    </svg>
  );
}

export function TravelIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" clipRule="evenodd" d="M15 4a1 1 0 0 0-.95 1.32l.9 2.68h-4.6l-.92-2.36A1 1 0 0 0 8.5 5H5a1 1 0 0 0 0 2h2.82l.5 1.27a1 1 0 0 0-.2.26L6.7 11.16a4.5 4.5 0 1 0 1.76.95l.78-1.45 1.83 4.7a1 1 0 1 0 1.86-.72L11.13 10h4.48l.55 1.65a4.5 4.5 0 1 0 1.9-.63L16.4 6h1.86c.41 0 .75.34.75.75V7a1 1 0 1 0 2 0v-.25A2.75 2.75 0 0 0 18.25 4H15Zm-9.3 9-1.08 2.03a1 1 0 0 0 1.76.94l1.09-2.01A2.5 2.5 0 1 1 5.7 13Zm11.13.64.72 2.18a1 1 0 0 0 1.9-.64l-.73-2.17a2.5 2.5 0 1 1-1.9.63Z" />
    </svg>
  );
}

export function ObjectsIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M10.41 3.59 11.6 2.4a2 2 0 0 1 2.82 0l1.3 1.3a1 1 0 0 0 .7.29h4.18a1.41 1.41 0 0 1 1 2.41L14.4 13.6a1.41 1.41 0 0 1-2.41-1V8.4l-3.11 3.12a2 2 0 0 0-.53 1.87L9.9 20H15a1 1 0 1 1 0 2H3a1 1 0 1 1 0-2h4.86L6.4 13.86a4 4 0 0 1 1.06-3.75L10.8 6.8l-.38-.38a2 2 0 0 1 0-2.82Z" />
      <path d="M16.99 12.43c-.21.2-.2.55.06.7a3 3 0 0 0 4.08-4.08c-.15-.26-.5-.27-.7-.06l-3.44 3.44Z" />
    </svg>
  );
}

export function SymbolsIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12.47 21.73a.92.92 0 0 1-.94 0C9.43 20.48 1 15.09 1 8.75A5.75 5.75 0 0 1 6.75 3c2.34 0 3.88.9 5.25 2.26A6.98 6.98 0 0 1 17.25 3 5.75 5.75 0 0 1 23 8.75c0 6.34-8.42 11.73-10.53 12.98Z" />
    </svg>
  );
}

/* ─── 2x2 grid (slash popup category rail for Apps) ───────────────────────── */
export function AppsGridIcon({ className, width = 20, height = 20 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor" aria-hidden="true">
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </svg>
  );
}

/* ─── SyncIcon (two-arrow circular refresh — Channel settings "synced" badge) ─ */
export function SyncIcon({ className, width = 18, height = 18, color = "currentColor" }: IconProps) {
  return (
    <svg
      className={className}
      width={width}
      height={height}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5.463 4.433A9.961 9.961 0 0 1 12 2c5.523 0 10 4.477 10 10 0 2.136-.67 4.116-1.81 5.74L17 12h3A8 8 0 0 0 6.46 6.347l-.997-1.914zm13.074 15.134A9.961 9.961 0 0 1 12 22C6.477 22 2 17.523 2 12c0-2.136.67-4.116 1.81-5.74L7 12H4a8 8 0 0 0 13.54 5.653l.997 1.914z"
        fill={color}
      />
    </svg>
  );
}

/* ─── Picture / Image (used by the "Blur" sensitive-filter option) ─────────── */
export function PictureIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" clipRule="evenodd" d="M2 5a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v14a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V5Zm13.35 8.13 3.5 4.67c.37.5.02 1.2-.6 1.2H5.81a.75.75 0 0 1-.59-1.22l1.86-2.32a1.5 1.5 0 0 1 2.34 0l.5.64 2.23-2.97a2 2 0 0 1 3.2 0ZM10.2 5.98c.23-.91-.88-1.55-1.55-.9a.93.93 0 0 1-1.3 0c-.67-.65-1.78-.01-1.55.9a.93.93 0 0 1-.65 1.12c-.9.26-.9 1.54 0 1.8.48.14.77.63.65 1.12-.23.91.88 1.55 1.55.9a.93.93 0 0 1 1.3 0c.67.65 1.78.01 1.55-.9a.93.93 0 0 1 .65-1.12c.9-.26.9-1.54 0-1.8a.93.93 0 0 1-.65-1.12Z" />
    </svg>
  );
}
/* ─── Filled checkmark (for badges / inline tick) ───────────────────────────── */
export function CheckBadgeIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M18.06 6.94a1.5 1.5 0 0 1 0 2.12l-8 8a1.5 1.5 0 0 1-2.12 0l-4-4a1.5 1.5 0 0 1 2.12-2.12L9 13.88l6.94-6.94a1.5 1.5 0 0 1 2.12 0Z" />
    </svg>
  );
}


/* ─── Check (filled — Discord's solid glyph; boost timeline node, etc.) ──────── */
export function CheckBoldIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path
        fill="currentColor"
        d="M21.7 5.3a1 1 0 0 1 0 1.4l-12 12a1 1 0 0 1-1.4 0l-6-6a1 1 0 1 1 1.4-1.4L9 16.58l11.3-11.3a1 1 0 0 1 1.4 0Z"
      />
    </svg>
  );
}

/* ─── DoubleCheckIcon (Inbox "Mark all as read" — two overlapping checks) ──── */
export function DoubleCheckIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path
        fill="currentColor"
        d="M18.06 5.3a1 1 0 0 1 .14 1.4l-8 10a1 1 0 0 1-1.45.12l-4-3.5a1 1 0 1 1 1.32-1.5l3.2 2.8 7.39-9.18a1 1 0 0 1 1.4-.14Z"
      />
      <path
        fill="currentColor"
        d="M23.06 5.3a1 1 0 0 1 .14 1.4l-8 10a1 1 0 0 1-1.43.13l-1.2-1.04a1 1 0 0 1 1.3-1.52l.42.36 7.37-9.19a1 1 0 0 1 1.4-.14Z"
      />
    </svg>
  );
}

/* ─── WebhookIcon (forked-path glyph — Integrations Webhooks row) ──────────── */
export function WebhookIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg
      className={className}
      width={width}
      height={height}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M10.46 15.83a3 3 0 1 1-2.92 0L9.7 12.1 6.4 6.3a5 5 0 1 1 7.83-1.06 1 1 0 1 1-1.73 1A3 3 0 1 0 8.13 5.7l3.83 6.67-1.5 3.46zm5.36-7.92a3 3 0 1 1 1.46 2.53l-3.83 6.67a5 5 0 1 1-7.83-1.06 1 1 0 1 1 1.73 1A3 3 0 1 0 11.87 19l3.83-6.67a3 3 0 0 1 .12-4.42zm-.7 6.5a1 1 0 0 1-1 1H7.7l1.83 3.18a3 3 0 1 1-1.73 1L5.4 14.4h8.72a1 1 0 0 1 1 1z" />
    </svg>
  );
}

/* ─── Chevron right (report wizard list rows) ─────────────────────────────── */
export function ChevronRightLargeIcon({ className, width = 16, height = 16 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 6 15 12 9 18" />
    </svg>
  );
}

/* ─── VerifiedAppBadgeIcon (white check inside the APP chip) ─────────────
 * The badge container paints the blurple background; this icon is just the
 * white check that sits inside. The check fills most of the 24×24 viewBox
 * so it reads at the same visual weight as the "APP" text next to it. */
export function VerifiedAppBadgeIcon({ className, width = 16, height = 16 }: IconProps) {
  return (
    <svg
      className={className}
      width={width}
      height={height}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        fill="#ffffff"
        d="M19.06 6.94a1.5 1.5 0 0 1 0 2.12l-8 8a1.5 1.5 0 0 1-2.12 0l-4-4a1.5 1.5 0 0 1 2.12-2.12L10 13.88l6.94-6.94a1.5 1.5 0 0 1 2.12 0Z"
      />
    </svg>
  );
}

/* ─── Three-dot kebab menu ─────────────────────────────────────────────────── */
export function DotsIcon({ className, width = 20, height = 20 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
    </svg>
  );
}

/* ─── Three-dot kebab menu (vertical) ──────────────────────────────────────── */
export function DotsVerticalIcon({ className, width = 20, height = 20 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor" aria-hidden="true">
      <circle cx="12" cy="5" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="12" cy="19" r="2" />
    </svg>
  );
}


/* ─── Image-edit: horizontal flip (Discord canonical) ────────────────────── */
export function FlipIcon({ className, width = 20, height = 20 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 1a1 1 0 0 1 1 1v20a1 1 0 1 1-2 0V2a1 1 0 0 1 1-1ZM2 5a3 3 0 0 1 3-3h4a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H5a3 3 0 0 1-3-3V5ZM15 2a1 1 0 1 0 0 2h2a1 1 0 1 0 0-2h-2ZM19 3a1 1 0 0 1 1-1 2 2 0 0 1 2 2 1 1 0 1 1-2 0 1 1 0 0 1-1-1ZM21 19a1 1 0 0 1 1 1 2 2 0 0 1-2 2 1 1 0 1 1 0-2 1 1 0 0 1 1-1ZM18 21a1 1 0 0 1-1 1h-2a1 1 0 1 1 0-2h2a1 1 0 0 1 1 1ZM22 8a1 1 0 1 0-2 0v2a1 1 0 1 0 2 0V8ZM21 13a1 1 0 0 1 1 1v2a1 1 0 1 1-2 0v-2a1 1 0 0 1 1-1Z" />
    </svg>
  );
}


/* ─── Heart (wishlist) ─────────────────────────────────────────────────────── */
export function HeartIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 21s-7-4.35-9.33-9.06A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.33 5.94C19 16.65 12 21 12 21Z" />
    </svg>
  );
}


/* ─── Clock (slash popup category rail) ───────────────────────────────────── */
export function HistoryClockIcon({ className, width = 20, height = 20 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8z" />
      <path d="M12.5 7H11v6l5 3 .75-1.23-4.25-2.52z" />
    </svg>
  );
}


/* ─── Info "i" circle (ignore-dialog "still see your activity" bullet) ────── */
export function InfoIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" clipRule="evenodd" d="M12 23a11 11 0 1 0 0-22 11 11 0 0 0 0 22Zm1-15a1 1 0 1 1-2 0 1 1 0 0 1 2 0Zm-1 2a1 1 0 0 1 1 1v6a1 1 0 1 1-2 0v-6a1 1 0 0 1 1-1Z" />
    </svg>
  );
}


/* ─── Mobile / Phone ──────────────────────────────────────────────────────── */
export function MobileIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5 4a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v16a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V4Zm5 16a1 1 0 0 1 1-1h2a1 1 0 1 1 0 2h-2a1 1 0 0 1-1-1ZM8 3a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V4a1 1 0 0 0-1-1H8Z"
      />
    </svg>
  );
}

/* ─── SlashCommandBadgeIcon (rounded-square with slash glyph — recently-used
 * slash command rows in the / popup). Uses evenodd fill-rule so the inner
 * slash cuts a hole in the rounded square. */
export function SlashCommandBadgeIcon({ className, width = 32, height = 32 }: IconProps) {
  return (
    <svg
      className={className}
      width={width}
      height={height}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M5 2a3 3 0 0 0-3 3v14a3 3 0 0 0 3 3h14a3 3 0 0 0 3-3V5a3 3 0 0 0-3-3H5Zm12.79 3.37a.25.25 0 0 0-.22-.37h-3.13a.75.75 0 0 0-.66.38L6.21 18.63c-.1.16.03.37.22.37h3.13c.27 0 .52-.14.66-.38l7.57-13.25Z"
      />
    </svg>
  );
}

/* ─── Person with clock (pending friend) ───────────────────────────────────── */
export function PendingPersonIcon({ className, width = 20, height = 20 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none" aria-hidden="true">
      <path
        d="M14 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm-1.2 5.5a8 8 0 0 0-9.8 7.5 1 1 0 0 0 1 1h8.4a1 1 0 0 0 .9-1.5 7 7 0 0 1-.5-7Zm6.45 1.55a4.5 4.5 0 1 0-4.5 4.5 4.5 4.5 0 0 0 4.5-4.5Zm-4.5-2.55a.55.55 0 0 1 .55.55v2l1.4.8a.55.55 0 1 1-.55.95l-1.7-.97a.55.55 0 0 1-.27-.48v-2.3a.55.55 0 0 1 .57-.55Z"
        fill="currentColor"
      />
    </svg>
  );
}


/* ─── Edit-emoji modal: reset/restore (curved arrow) ─────────────────────── */
export function RestoreIcon({ className, width = 20, height = 20 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 5V2L8 6l4 4V7a5 5 0 0 1 5 5 5 5 0 0 1-5 5 5 5 0 0 1-5-5H5a7 7 0 0 0 7 7 7 7 0 0 0 7-7 7 7 0 0 0-7-7Z" />
    </svg>
  );
}


/* ─── Image-edit: rotate (Discord canonical — arrow into bracket) ────────── */
export function RotateIcon({ className, width = 20, height = 20 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M8.3 1.3a1 1 0 0 0 0 1.4l.29.3H6a4 4 0 0 0-4 4v3a1 1 0 1 0 2 0V7c0-1.1.9-2 2-2h2.59l-.3.3a1 1 0 0 0 1.42 1.4l2-2a1 1 0 0 0 0-1.4l-2-2a1 1 0 0 0-1.42 0ZM22 11a3 3 0 0 0-3-3h-8a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-8Z" />
    </svg>
  );
}


/* ─── Selected-option check: white circle + brand-coloured ring + check ─────
   Used by the Select dropdown's active option. The path renders in
   currentColor (set to brand blue by the consumer); the inner circle gives
   the white "well" the check sits in. */
export function SelectedCheckIcon({ className, width = 20, height = 20 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <circle cx="12" cy="12" r="10" fill="white" />
      <path
        fill="currentColor"
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 23a11 11 0 1 0 0-22 11 11 0 0 0 0 22Zm5.7-13.3a1 1 0 0 0-1.4-1.4L10 14.58l-2.3-2.3a1 1 0 0 0-1.4 1.42l3 3a1 1 0 0 0 1.4 0l7-7Z"
      />
    </svg>
  );
}

/* ─── ChannelFollowIcon (followed-channel arrow — Integrations row) ───────── */
export function ChannelFollowIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg
      className={className}
      width={width}
      height={height}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M4 4h6a2 2 0 0 1 2 2v3h-2V6H4v12h6v-3h2v3a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm12.59 4l-2.3-2.3 1.42-1.4L21 9.6l-5.3 5.3-1.4-1.42L16.58 11H8V9h8.59z" />
    </svg>
  );
}

/* ─── Forward-slash (slash popup category rail) ───────────────────────────── */
export function SlashCategoryIcon({ className, width = 20, height = 20 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor" aria-hidden="true">
      <path d="M14.5 4l-5 16h-2l5-16h2z" />
    </svg>
  );
}

/* ─── Phone (handset) — DM voice call button ──────────────────────────────── */
export function PhoneCallIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor" aria-hidden="true">
      <path d="M6.62 10.79a15.46 15.46 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24 11.36 11.36 0 0 0 3.56.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.56a1 1 0 0 1-.25 1.02l-2.2 2.21z" />
    </svg>
  );
}

export function SoundboardSpeakerIcon({ className, width = 16, height = 16 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 3a1 1 0 0 0-1-1h-.06a1 1 0 0 0-.74.32L5.92 7H3a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h2.92l4.28 4.68a1 1 0 0 0 .74.32H11a1 1 0 0 0 1-1V3ZM15.1 20.75c-.58.14-1.1-.33-1.1-.92v-.03c0-.5.37-.92.85-1.05a7 7 0 0 0 0-13.5A1.11 1.11 0 0 1 14 4.2v-.03c0-.6.52-1.06 1.1-.92a9 9 0 0 1 0 17.5Z" />
      <path d="M15.16 16.51c-.57.28-1.16-.2-1.16-.83v-.14c0-.43.28-.8.63-1.02a3 3 0 0 0 0-5.04c-.35-.23-.63-.6-.63-1.02v-.14c0-.63.59-1.1 1.16-.83a5 5 0 0 1 0 9.02Z" />
    </svg>
  );
}

/* ─── Show User Profile — silhouette in a circle ──────────────────────────── */
export function ShowUserProfileIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" clipRule="evenodd" d="M12 23a11 11 0 1 0 0-22 11 11 0 0 0 0 22Zm0-13a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6.6 17.2A10 10 0 0 0 12 19a10 10 0 0 0 5.4-1.8 1 1 0 0 0 .42-1.06A6 6 0 0 0 12 11a6 6 0 0 0-5.82 5.14 1 1 0 0 0 .42 1.06Z" />
    </svg>
  );
}

/* ─── Upload arrow (file-picker row — arrow up over a tray) ──────────────────── */
export function UploadArrowIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none">
      <path
        fill="currentColor"
        d="M13 16V5.41l3.3 3.3a1 1 0 1 0 1.4-1.42l-5-5a1 1 0 0 0-1.4 0l-5 5a1 1 0 0 0 1.4 1.42L11 5.4V16a1 1 0 1 0 2 0ZM3 20a1 1 0 1 0 0 2h18a1 1 0 1 0 0-2H3Z"
      />
    </svg>
  );
}


/* ─── Warning triangle (block-dialog "can interact in GDMs/servers" bullet) ─ */
export function WarningIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" clipRule="evenodd" d="M12.49 2.99a1 1 0 0 0-1.74 0L0.99 19.97a1 1 0 0 0 .87 1.5h19.86a1 1 0 0 0 .87-1.5L12.49 2.99ZM12.86 8.99a.87.87 0 1 0-1.72 0v5.74a.86.86 0 0 0 1.72 0V8.99Zm-.83 9.86a1.13 1.13 0 1 0 0-2.26 1.13 1.13 0 0 0 0 2.26Z" />
    </svg>
  );
}


/* ─── X mark (plain) ───────────────────────────────────────────────────────── */
export function XmarkIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

/* ─── Circle-Xmark (remove member from role list) ────────────────────────── */
export function CircleXIcon({ className, width = 24, height = 24 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path d="M12 23a11 11 0 1 0 0-22 11 11 0 0 0 0 22Zm4.7-15.7a1 1 0 0 0-1.4 0L12 10.58l-3.3-3.3a1 1 0 0 0-1.4 1.42L10.58 12l-3.3 3.3a1 1 0 1 0 1.42 1.4L12 13.42l3.3 3.3a1 1 0 0 0 1.4-1.42L13.42 12l3.3-3.3a1 1 0 0 0 0-1.4Z" />
    </svg>
  );
}


/* ─── Zoom-in (magnifying glass + plus, Discord canonical) ───────────────── */
export function ZoomInIcon({ className, width = 20, height = 20 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" clipRule="evenodd" d="M15.62 17.03a9 9 0 1 1 1.41-1.41l4.68 4.67a1 1 0 0 1-1.42 1.42l-4.67-4.68ZM17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z" />
      <path d="M11 7a1 1 0 1 0-2 0v2H7a1 1 0 1 0 0 2h2v2a1 1 0 1 0 2 0v-2h2a1 1 0 1 0 0-2h-2V7Z" />
    </svg>
  );
}


/* ─── Zoom-out (magnifying glass + minus, Discord canonical) ─────────────── */
export function ZoomOutIcon({ className, width = 20, height = 20 }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" width={width} height={height} fill="currentColor">
      <path fillRule="evenodd" clipRule="evenodd" d="M15.62 17.03a9 9 0 1 1 1.41-1.41l4.68 4.67a1 1 0 0 1-1.42 1.42l-4.67-4.68ZM17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z" />
      <path d="M6 10a1 1 0 0 1 1-1h6a1 1 0 1 1 0 2H7a1 1 0 0 1-1-1Z" />
    </svg>
  );
}
