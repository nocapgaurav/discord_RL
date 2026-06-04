"use client";

import React, { createContext, useContext } from "react";

interface ChannelSettingsContextValue {
  /** Whether the modal is currently mid-shake (set by parent on close attempt
   *  while dirty). Consumed by SettingsSaveBar to flash red. */
  shaking: boolean;
  /** Sub-pages call this on every render to publish their dirty state up to
   *  the modal so close attempts know whether to shake or close. */
  setDirty: (dirty: boolean) => void;
}

const Ctx = createContext<ChannelSettingsContextValue | null>(null);

export function ChannelSettingsProvider({
  value,
  children,
}: {
  value: ChannelSettingsContextValue;
  children: React.ReactNode;
}) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useChannelSettings(): ChannelSettingsContextValue {
  const v = useContext(Ctx);
  // Returning a no-op fallback keeps consumers cheap to render outside the
  // modal (e.g. unit tests, Storybook) without crashing.
  return (
    v ?? {
      shaking: false,
      setDirty: () => {},
    }
  );
}
