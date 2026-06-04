/**
 * 1:1 mirror of `BanResponse` + `BannedUserSummary` from
 * `backend/app/api/tail.py`. Keep field names + nullability in sync.
 */

export interface BannedUserSummary {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
}

export interface Ban {
  ban_id: number;
  server_id: number;
  user_id: number;
  banned_by: number;
  reason: string | null;
  delete_message_seconds: number;
  /** ISO-8601 UTC. Convert to local TZ for display. */
  banned_at: string;
  /** ISO-8601 UTC; null for permanent bans. */
  expires_at: string | null;
  user: BannedUserSummary;
}
