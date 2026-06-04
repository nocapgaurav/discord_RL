/**
 * Message timestamp helpers. All output is in the viewer's LOCAL timezone
 * (backend stores UTC; never render Z / UTC / +00:00 to the user).
 */

/**
 * Parse a backend timestamp as UTC. The API serializes naive UTC datetimes
 * (e.g. "2026-06-01T17:08:33") WITHOUT a timezone designator. Per the ES spec,
 * `new Date()` parses such a date-time string as *local* time, which skews
 * every displayed timestamp by the viewer's UTC offset (e.g. messages showing
 * 17:08 instead of 22:38 in IST). Appending "Z" when no offset is present
 * forces correct UTC interpretation; strings that already carry a designator
 * (Z / +HH:MM / -HH:MM) are passed through untouched.
 */
export function parseUtc(iso: string): Date {
  const hasTz = /[zZ]|[+-]\d{2}:?\d{2}$/.test(iso);
  return new Date(hasTz ? iso : `${iso}Z`);
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function timeOnly(d: Date): string {
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

/** "Today at 14:32", "Yesterday at 09:10", or "11/05/2026 14:32". */
export function formatMessageTimestamp(iso: string): string {
  const d = parseUtc(iso);
  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (isSameDay(d, now)) return `Today at ${timeOnly(d)}`;
  if (isSameDay(d, yesterday)) return `Yesterday at ${timeOnly(d)}`;
  return `${d.toLocaleDateString()} ${timeOnly(d)}`;
}

/** Short clock for the hover/compact line, e.g. "14:32". */
export function formatClock(iso: string): string {
  return timeOnly(parseUtc(iso));
}

/** Full local date+time for timestamp hover tooltips, e.g.
 *  "Friday, May 29, 2026 at 6:53 PM". Always rendered in the user's local
 *  timezone (never UTC). */
export function formatFullTimestamp(iso: string): string {
  const d = parseUtc(iso);
  const date = d.toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const time = d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  // Put the meridiem (AM/PM) on its own line for the timestamp hover tooltip,
  // e.g. "Friday, May 29, 2026 at 6:53\nPM". Locales without a space-separated
  // meridiem (24-hour clocks) fall through unchanged.
  const withMeridiemBreak = time.replace(/\s(AM|PM)$/i, "\n$1");
  return `${date} at ${withMeridiemBreak}`;
}

/** Compact local date + time, e.g. "Feb 14, 2026, 11:28 PM". Used by the
 *  Members table when the exact-time modifier (Shift + Meta) is held — the
 *  relative "13d ago" labels swap to this absolute form. Always local TZ. */
export function formatExactDateTime(iso: string): string {
  const d = parseUtc(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Day-separator label, e.g. "25 May 2026". */
export function formatDaySeparator(iso: string): string {
  return parseUtc(iso).toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

/** YYYY-M-D local key for grouping messages into day buckets. */
export function localDayKey(iso: string): string {
  const d = parseUtc(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Long-form "just now" / "6 minutes ago" / "3 hours ago" / "2 months ago"
 *  relative label — matches Discord's channel-browser "Active <x> ago" copy
 *  (where formatRelativeTime's compact "6m ago" form is too terse). */
export function formatRelativeTimeLong(iso: string): string {
  const diffMs = Date.now() - parseUtc(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"} ago`;
  if (mins < 1) return "just now";
  if (mins < 60) return unit(mins, "minute");
  const hours = Math.floor(mins / 60);
  if (hours < 24) return unit(hours, "hour");
  const days = Math.floor(hours / 24);
  if (days < 30) return unit(days, "day");
  const months = Math.floor(days / 30);
  if (months < 12) return unit(months, "month");
  return unit(Math.floor(months / 12), "year");
}

/** Compact "just now" / "5m ago" / "8h ago" / "6d ago" relative label. */
export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - parseUtc(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

/**
 * Live invite-expiry countdown, formatted "DD:HH:MM:SS" (zero-padded), matching
 * Discord's server-settings Invites table (e.g. `04:00:36:16`). Returns "∞" when
 * the invite never expires (null), and "Expired" once the deadline has passed.
 */
export function formatInviteCountdown(expiresIso: string | null): string {
  if (!expiresIso) return "∞";
  let totalSecs = Math.floor((new Date(expiresIso).getTime() - Date.now()) / 1000);
  if (totalSecs <= 0) return "Expired";
  const days = Math.floor(totalSecs / 86400);
  totalSecs -= days * 86400;
  const hours = Math.floor(totalSecs / 3600);
  totalSecs -= hours * 3600;
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs - mins * 60;
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${pad(days)}:${pad(hours)}:${pad(mins)}:${pad(secs)}`;
}

/** Compact "ends in 3h" / "ended" label for polls. */
export function formatPollTimeLeft(expiresIso: string): string {
  const diffMs = parseUtc(expiresIso).getTime() - Date.now();
  if (diffMs <= 0) return "Poll closed";
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `${mins}m left`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h left`;
  return `${Math.floor(hours / 24)}d left`;
}
