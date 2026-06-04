import type { ComponentType } from "react";
import {
  BotIcon,
  CompassIcon,
  GameControllerIcon,
  LinkIcon,
  PencilIcon,
  StudentHubIcon,
} from "@/components/icons";
import { parseUtc } from "@/lib/time";
import type { DateFilter, DatePreset } from "./types";

type IconC = ComponentType<{ className?: string; width?: number; height?: number }>;

/** Date-range radio options (Custom Range is handled separately in the UI). */
export const DATE_PRESETS: { value: DatePreset; label: string }[] = [
  { value: "all", label: "All" },
  { value: "1h", label: "Past 1 hr" },
  { value: "24h", label: "Past 24 hrs" },
  { value: "7d", label: "Past 7 days" },
  { value: "2w", label: "Past 2 weeks" },
  { value: "4w", label: "Past 4 weeks" },
  { value: "3m", label: "Past 3 months" },
];

const PRESET_MS: Record<Exclude<DatePreset, "all" | "custom">, number> = {
  "1h": 3_600_000,
  "24h": 86_400_000,
  "7d": 7 * 86_400_000,
  "2w": 14 * 86_400_000,
  "4w": 28 * 86_400_000,
  "3m": 90 * 86_400_000,
};

/** True when the filter actually constrains anything (drives the active-slider dot). */
export function dateFilterActive(f: DateFilter): boolean {
  if (f.preset === "all") return false;
  if (f.preset === "custom") return Boolean(f.after || f.before);
  return true;
}

/** Whether an ISO-8601 timestamp passes a date-range filter. */
export function dateFilterPasses(iso: string | null | undefined, f: DateFilter): boolean {
  if (!dateFilterActive(f)) return true;
  if (!iso) return false;
  const t = parseUtc(iso).getTime();
  if (Number.isNaN(t)) return false;
  if (f.preset === "custom") {
    // The bare `YYYY-MM-DD` boundaries carry no zone, so parse them as UTC too
    // (matching the backend's UTC timestamps) instead of the viewer's local day.
    if (f.after && t < parseUtc(`${f.after}T00:00:00`).getTime()) return false;
    if (f.before && t > parseUtc(`${f.before}T23:59:59`).getTime()) return false;
    return true;
  }
  if (f.preset === "all") return true;
  return t >= Date.now() - PRESET_MS[f.preset];
}

/** Signals filter options. Only "timed_out" is backed by data
 *  (communication_disabled_until); the rest aren't tracked in this instance. */
export const SIGNAL_OPTIONS: { value: string; label: string; disabled?: boolean }[] = [
  { value: "unusual_dm", label: "Unusual DM activity", disabled: true },
  { value: "timed_out", label: "Timed out" },
  { value: "unusual_account", label: "Unusual account activity", disabled: true },
  { value: "quarantined", label: "Quarantined", disabled: true },
];

/** Non-invite join-method categories — the "Other Join Methods" submenu rows. */
export const JOIN_METHOD_CATEGORIES: { value: string; label: string; icon: IconC }[] = [
  { value: "discovery", label: "Server Discovery", icon: CompassIcon },
  { value: "vanity", label: "Vanity URL", icon: LinkIcon },
  { value: "bot", label: "Bot Invite", icon: BotIcon },
  { value: "student_hub", label: "Student Hub", icon: StudentHubIcon },
  { value: "manual", label: "Manual Verification", icon: PencilIcon },
  { value: "linked_channel", label: "Linked Channel", icon: GameControllerIcon },
];

/** Display label for the JOIN METHOD column: invite joins show the code,
 *  everything else its category label. */
export function joinMethodLabel(
  method: string | null | undefined,
  sourceId?: string | null,
): string {
  if (!method) return "Unknown";
  if (method === "invite_code") return sourceId ?? "Invite link";
  return JOIN_METHOD_CATEGORIES.find((c) => c.value === method)?.label ?? method;
}

/** Category icon for the JOIN METHOD column (invite joins use LinkIcon). */
export function joinMethodIcon(method: string | null | undefined): IconC | null {
  if (!method) return null;
  if (method === "invite_code") return LinkIcon;
  return JOIN_METHOD_CATEGORIES.find((c) => c.value === method)?.icon ?? null;
}
