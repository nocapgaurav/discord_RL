/**
 * Persistent voice prefs for the bottom user-panel toggles (mic-mute +
 * deafen). Backed by `/api/users/@me/voice-state` — the single per-user
 * row in `voice_states`. Modeled on `lib/channelNotifications.ts`.
 *
 * The same row is also written by the guild-scoped voice endpoint when the
 * user joins a voice channel; this hook only touches `self_mute` /
 * `self_deaf` so it can't clobber `channel_id` mid-session.
 */

import { useMemo } from "react";
import useSWR, { mutate } from "swr";

import { USER_ENDPOINTS } from "@/api/endpoints";
import { fetcher, mutationFetcher } from "./fetcher";

export interface VoiceStatePrefs {
  /** True when the user has their microphone muted in the panel. */
  selfMute: boolean;
  /** True when the user has their audio output deafened. */
  selfDeaf: boolean;
}

/** Wire shape — mirrors `VoiceStateResponse` in `backend/app/api/tail.py`. */
interface VoiceStateWire {
  user_id: number;
  channel_id: number | null;
  server_id: number | null;
  is_deaf: number;
  is_mute: number;
  self_deaf: number;
  self_mute: number;
  self_video: number;
  self_stream: number;
  suppress: number;
}

const DEFAULTS: VoiceStatePrefs = { selfMute: false, selfDeaf: false };

function adapt(wire: VoiceStateWire | undefined): VoiceStatePrefs {
  if (!wire) return DEFAULTS;
  return {
    selfMute: wire.self_mute === 1,
    selfDeaf: wire.self_deaf === 1,
  };
}

/** Reactive subscription. Returns DEFAULTS while the initial GET is in flight. */
export function useVoiceState(): VoiceStatePrefs {
  const { data } = useSWR<VoiceStateWire>(USER_ENDPOINTS.voiceState, fetcher);
  return useMemo(() => adapt(data), [data]);
}

async function patch(body: {
  self_mute?: boolean;
  self_deaf?: boolean;
}): Promise<void> {
  const url = USER_ENDPOINTS.voiceState;
  const next = await mutationFetcher<VoiceStateWire>(url, {
    method: "PATCH",
    body,
  });
  // Seed the SWR cache so the toggle visibly flips before revalidation,
  // then revalidate against the server for correctness.
  await mutate(url, next, { revalidate: false });
  await mutate(url);
}

export function setSelfMute(selfMute: boolean): Promise<void> {
  return patch({ self_mute: selfMute });
}

export function setSelfDeaf(selfDeaf: boolean): Promise<void> {
  return patch({ self_deaf: selfDeaf });
}
