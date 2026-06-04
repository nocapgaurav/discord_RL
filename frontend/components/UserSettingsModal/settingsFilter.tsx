"use client";

import React, { createContext, useContext } from "react";
import { matchesQuery } from "./searchIndex";

/**
 * Active settings-search query, provided by UserSettingsModal. Empty string
 * means "not searching" — in which case {@link FilterRow} renders everything.
 *
 * When searching, the modal filters the left nav to matching sections, opens
 * the top match, and each content section uses `FilterRow` to render ONLY the
 * settings whose label/keywords match — mirroring Discord's in-place filtering.
 */
const SettingsFilterCtx = createContext<string>("");

export const SettingsFilterProvider = SettingsFilterCtx.Provider;

export function useSettingsFilterQuery(): string {
  return useContext(SettingsFilterCtx);
}

/**
 * Renders its children only when the active query matches one of `terms`
 * (or when there is no active query). Use it to wrap a setting row, and to wrap
 * a sub-section heading + block (pass the heading label plus every child term so
 * the heading shows whenever any of its rows would).
 */
export function FilterRow({
  terms,
  children,
}: {
  terms: (string | undefined | null)[];
  children: React.ReactNode;
}) {
  const query = useContext(SettingsFilterCtx);
  return matchesQuery(query, terms) ? <>{children}</> : null;
}
