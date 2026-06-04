export type { Role, Permission } from "@/lib/discord";

export type PermissionCategoryKey =
  | "general"
  | "membership"
  | "text"
  | "voice"
  | "stage"
  | "apps"
  | "events"
  | "advanced";

/** Editor working copy of a role (diffed against the server `Role` for the
 *  unsaved-changes bar). `bits` holds `permissions_bits` parsed to BigInt. */
export interface RoleDraft {
  name: string;
  color: number;
  hoist: boolean;
  mentionable: boolean;
  bits: bigint;
}
