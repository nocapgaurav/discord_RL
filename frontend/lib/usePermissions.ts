"use client";

import { useCallback, useMemo } from "react";
import useSWR, { useSWRConfig } from "swr";
import { PERMISSION_ENDPOINTS } from "@/api/endpoints";
import { fetcher } from "@/lib/fetcher";

/** The scoped `mutate` callback returned by `useSWRConfig()`. */
type SWRMutator = ReturnType<typeof useSWRConfig>["mutate"];

/** Backend effective-permissions response (server- or channel-level).
 *  Mirrors `EffectivePermissionsResponse` in `backend/app/schemas/rbac.py`. */
interface EffectivePermissions {
  bits: string;
  permissions: string[];
  is_owner: boolean;
  is_admin: boolean;
}

export interface PermissionState {
  /** True if the current user effectively has `key` (owner/admin → always true). */
  has: (key: string) => boolean;
  isOwner: boolean;
  isAdmin: boolean;
  /** True until the effective-permissions response resolves. Gate *destructive*
   *  UI as "no" while loading (fail-closed); the composer treats it as "yes"
   *  (fail-open) so it isn't dead during the fetch. */
  isLoading: boolean;
  error: unknown;
}

function usePermissionState(key: string | null): PermissionState {
  const { data, error, isLoading } = useSWR<EffectivePermissions>(key, fetcher);
  const permSet = useMemo(() => new Set(data?.permissions ?? []), [data]);
  const isOwner = data?.is_owner ?? false;
  const isAdmin = data?.is_admin ?? false;
  const has = useCallback(
    (perm: string) => isOwner || isAdmin || permSet.has(perm),
    [isOwner, isAdmin, permSet],
  );
  return { has, isOwner, isAdmin, isLoading: isLoading && data === undefined, error };
}

/** Current user's effective **server-level** permissions in a guild. */
export function useGuildPermissions(guildId: number | null | undefined): PermissionState {
  return usePermissionState(
    guildId != null ? PERMISSION_ENDPOINTS.memberPerms(guildId) : null,
  );
}

/** Current user's effective **channel-level** permissions (server perms folded
 *  with channel overwrites, implicit denials and timeout). */
export function useChannelPermissions(
  channelId: number | null | undefined,
): PermissionState {
  return usePermissionState(
    channelId != null ? PERMISSION_ENDPOINTS.channelPerms(channelId) : null,
  );
}

/** Revalidate effective-permission caches after a role / overwrite / member-role
 *  mutation — a member's server perms (and every channel's derived perms) can
 *  shift. Pass `mutate` from `useSWRConfig()`. */
export function invalidatePermissions(
  mutate: SWRMutator,
  opts: { guildId?: number; channelId?: number } = {},
): void {
  if (opts.guildId != null) {
    void mutate(PERMISSION_ENDPOINTS.memberPerms(opts.guildId));
  }
  if (opts.channelId != null) {
    void mutate(PERMISSION_ENDPOINTS.channelPerms(opts.channelId));
  }
  // Channel-level perms derive from roles + overwrites — refresh them all.
  void mutate(
    (k: unknown) =>
      typeof k === "string" &&
      k.startsWith("/api/channels/") &&
      k.includes("/permissions/"),
  );
}
