"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import QuickSwitcher from "./QuickSwitcher";

interface QuickSwitcherContextValue {
  /** Open the Quick Switcher dialog. */
  open: () => void;
}

const QuickSwitcherContext = createContext<QuickSwitcherContextValue>({
  open: () => {},
});

/** Access the Quick Switcher opener from any descendant of the provider. */
export function useQuickSwitcher(): QuickSwitcherContextValue {
  return useContext(QuickSwitcherContext);
}

/**
 * Owns the single Quick Switcher dialog instance + the global ⌘/Ctrl-K shortcut.
 * Mounted high in the app shell so the dialog overlays every surface and the
 * shortcut works from servers, DMs, and settings alike.
 */
export function QuickSwitcherProvider({ children }: { children: React.ReactNode }) {
  const [isOpen, setIsOpen] = useState(false);
  const open = useCallback(() => setIsOpen(true), []);
  const close = useCallback(() => setIsOpen(false), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <QuickSwitcherContext.Provider value={{ open }}>
      {children}
      {isOpen && <QuickSwitcher onClose={close} />}
    </QuickSwitcherContext.Provider>
  );
}
