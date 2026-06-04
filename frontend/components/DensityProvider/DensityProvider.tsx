"use client";

import { useEffect, useRef } from "react";
import { useUserSettings } from "@/lib/useUserSettings";
import { desaturateCssColor } from "@/lib/colorUtils";

/**
 * Applies the user's Appearance/Accessibility preferences as data-attributes and
 * CSS custom properties on `<html>`, so the whole app — including the settings
 * Preview panels (real DOM) — reacts via plain CSS. This is the single place
 * that bridges persisted settings → global presentation; per-component nuances
 * (compact message layout, role-colour modes) read the same attributes through
 * `:global(html[data-…])` selectors in their own CSS modules.
 *
 * Mounted once near the app root. Returns nothing.
 */

/** Snapshot of the original `:root` colour tokens, read once from the
 *  stylesheet so saturation can recompute them idempotently from the pristine
 *  base values. Module-scoped so it survives re-renders. */
let tokenSnapshot: Map<string, string> | null = null;

function getTokenSnapshot(): Map<string, string> {
  if (tokenSnapshot) return tokenSnapshot;
  const map = new Map<string, string>();
  try {
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue; // cross-origin sheet — skip
      }
      for (const rule of Array.from(rules)) {
        if (!(rule instanceof CSSStyleRule)) continue;
        // Only the global `:root` token block (not `[data-density]` etc.).
        if (!/(^|,)\s*:root\s*(,|$)/.test(rule.selectorText)) continue;
        const style = rule.style;
        for (let i = 0; i < style.length; i++) {
          const prop = style.item(i);
          if (!prop.startsWith("--")) continue;
          const val = style.getPropertyValue(prop).trim();
          // Only desaturatable plain colours (skip var()/gradients/lengths).
          if (desaturateCssColor(val, 1) !== null && !map.has(prop)) {
            map.set(prop, val);
          }
        }
      }
    }
  } catch {
    /* stylesheet access failed — saturation simply won't recompute tokens */
  }
  tokenSnapshot = map;
  return map;
}

export function DensityProvider() {
  const { settings } = useUserSettings();
  // Track which tokens we've overridden so we can cleanly revert at 100%.
  const overriddenRef = useRef<string[]>([]);

  useEffect(() => {
    const root = document.documentElement;

    // ── Visual density ──────────────────────────────────────────────────────
    const ui =
      settings.ui_density === "compact" || settings.ui_density === "spacious"
        ? settings.ui_density
        : "default";
    const chat = settings.chat_display === "compact" ? "compact" : "default";
    const gap = Math.max(0, Math.min(24, settings.message_group_spacing ?? 16));
    root.setAttribute("data-density", ui);
    root.setAttribute("data-chat-display", chat);
    root.style.setProperty("--message-group-gap", `${gap}px`);

    // ── Text readability ─────────────────────────────────────────────────────
    const fontSize = Math.max(12, Math.min(24, settings.chat_font_size ?? 16));
    root.style.setProperty("--chat-font-size", `${fontSize}px`);
    root.setAttribute("data-underline-links", settings.underline_links === 1 ? "1" : "0");
    root.setAttribute("data-display-name-styles", settings.display_name_styles === 1 ? "1" : "0");

    // ── Colour & contrast ────────────────────────────────────────────────────
    const sat = Math.max(0, Math.min(100, settings.saturation ?? 100));
    // Desaturate the UI theme TOKENS (recomputed from their pristine snapshot)
    // rather than CSS-filtering the whole app. This leaves user content
    // untouched — images, videos, avatars (inline/real colours) and role
    // colours (inline `--role-color`) keep full saturation — exactly like
    // Discord, and it works even at 0% (a filter would grey everything).
    // Clear any stale <body> filter from the previous (filter-based) approach.
    document.body.style.removeProperty("filter");
    const snap = getTokenSnapshot();
    if (sat >= 100) {
      for (const prop of overriddenRef.current) root.style.removeProperty(prop);
      overriddenRef.current = [];
    } else {
      const factor = sat / 100;
      const applied: string[] = [];
      snap.forEach((orig, prop) => {
        const next = desaturateCssColor(orig, factor);
        if (next) {
          root.style.setProperty(prop, next);
          applied.push(prop);
        }
      });
      overriddenRef.current = applied;
    }
    // `--app-saturation` drives the role-colour ("custom colours") desaturation
    // in CSS, applied only when the "Apply saturation to custom colours" toggle
    // is on (see globals.css `[data-saturation-custom="1"] .rc-name`).
    root.style.setProperty("--app-saturation", `${sat}%`);
    root.setAttribute("data-saturation-custom", settings.saturation_custom_colours === 1 ? "1" : "0");
    root.setAttribute("data-high-contrast", settings.high_contrast === 1 ? "1" : "0");
    const roleColours =
      settings.role_colours === "everywhere" || settings.role_colours === "nowhere"
        ? settings.role_colours
        : "names";
    root.setAttribute("data-role-colours", roleColours);
    root.setAttribute("data-onoff-indicators", settings.onoff_indicators === 1 ? "1" : "0");
  }, [settings]);

  return null;
}
