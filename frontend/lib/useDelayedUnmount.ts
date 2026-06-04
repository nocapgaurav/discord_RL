import { useEffect, useState } from "react";

/**
 * Keeps a component mounted for `exitMs` after `open` flips to `false`, so an
 * exit/close CSS animation can finish before the element is removed from the
 * DOM. Returns whether the component should currently be rendered.
 *
 * Pattern: render `{mounted && <Surface open={open} … />}` and let the surface
 * pick its enter vs. exit animation off the `open` flag. Shared so dismissible
 * surfaces (menus, popovers) don't each re-implement the deferred-unmount dance.
 */
export function useDelayedUnmount(open: boolean, exitMs: number): boolean {
  const [mounted, setMounted] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    const timer = setTimeout(() => setMounted(false), exitMs);
    return () => clearTimeout(timer);
  }, [open, exitMs]);

  return mounted;
}
