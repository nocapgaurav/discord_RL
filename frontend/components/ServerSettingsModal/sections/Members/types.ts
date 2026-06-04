export type { GuildMember, Role } from "@/lib/discord";

export type MemberSortField = "joined" | "name";
export type MemberSortDir = "asc" | "desc";
export type PageSize = 12 | 25 | 50 | 100;

/** Filterable column identifiers (Name has no functional filter). */
export type FilterColumn =
  | "memberSince"
  | "joinedDiscord"
  | "joinMethod"
  | "roles"
  | "signals";

/** Date-range filter presets shared by the Member Since + Joined Discord columns. */
export type DatePreset = "all" | "1h" | "24h" | "7d" | "2w" | "4w" | "3m" | "custom";

export interface DateFilter {
  preset: DatePreset;
  /** ISO date (YYYY-MM-DD) lower bound when preset === "custom". */
  after?: string;
  /** ISO date (YYYY-MM-DD) upper bound when preset === "custom". */
  before?: string;
}

/** Single-select Join Method filter: All, a specific invite code, or a
 *  non-invite category (server discovery / vanity / bot / etc.). */
export type JoinMethodValue =
  | { kind: "all" }
  | { kind: "code"; code: string }
  | { kind: "category"; category: string };
