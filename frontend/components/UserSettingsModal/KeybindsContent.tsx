"use client";

import React from "react";
import { InfoIcon } from "@/components/icons";
import { matchesQuery } from "./searchIndex";
import { useSettingsFilterQuery } from "./settingsFilter";
import styles from "./KeybindsContent.module.css";

// ── Key badge helpers ────────────────────────────────────────────────────────

type KeyToken =
  | { kind: "mod";  symbol: string; label: string }
  | { kind: "key";  text: string }
  | { kind: "word"; text: string };

const CMD:   KeyToken = { kind: "mod",  symbol: "⌘", label: "Command" };
const OPT:   KeyToken = { kind: "mod",  symbol: "⌥", label: "Option"  };
const SHIFT: KeyToken = { kind: "mod",  symbol: "⇧", label: "Shift"   };
const UP:    KeyToken = { kind: "key",  text: "▲"  };
const DOWN:  KeyToken = { kind: "key",  text: "▼"  };
const RIGHT: KeyToken = { kind: "key",  text: "▶"  };
const DEL:   KeyToken = { kind: "key",  text: "⌫"  };
const RET:   KeyToken = { kind: "key",  text: "⏎"  };
const ESC:   KeyToken = { kind: "word", text: "ESC" };
const SPC:   KeyToken = { kind: "word", text: "SPACEBAR" };
const PGU:   KeyToken = { kind: "word", text: "PAGE UP" };
const PGD:   KeyToken = { kind: "word", text: "PAGE DOWN" };
const F10:   KeyToken = { kind: "word", text: "F10" };
const ANY:   KeyToken = { kind: "word", text: "ANY KEY" };

function k(text: string): KeyToken { return { kind: "key", text }; }

function KeyBadge({ token }: { token: KeyToken }) {
  if (token.kind === "mod") {
    return (
      <span className={styles.kbMod} aria-label={token.label}>
        {token.symbol}
      </span>
    );
  }
  if (token.kind === "word") {
    return <span className={styles.kbWord}>{token.text}</span>;
  }
  return <span className={styles.kbKey}>{token.text}</span>;
}

function KeyCombo({ combo }: { combo: KeyToken[] }) {
  return (
    <div className={styles.kbCombo}>
      {combo.map((t, i) => (
        <KeyBadge key={i} token={t} />
      ))}
    </div>
  );
}

function KeyCombos({ combos }: { combos: KeyToken[][] }) {
  return (
    <div className={styles.kbCombos}>
      {combos.map((c, i) => <KeyCombo key={i} combo={c} />)}
    </div>
  );
}

// ── Row ──────────────────────────────────────────────────────────────────────

function KbRow({ label, combos }: { label: string; combos: KeyToken[][] }) {
  return (
    <>
      <div className={styles.kbRow}>
        <span className={styles.kbLabel}>{label}</span>
        <KeyCombos combos={combos} />
      </div>
      <div className={styles.kbDivider} />
    </>
  );
}

// ── Group ────────────────────────────────────────────────────────────────────

interface Group {
  title: string;
  subtitle?: string;
  /** `keywords` are extra search terms (synonyms) that mirror searchIndex.ts so
   *  in-content filtering matches the same terms as the nav-section filter. */
  rows: { label: string; combos: KeyToken[][]; keywords?: string[] }[];
}

function KbGroup({ group }: { group: Group }) {
  return (
    <fieldset className={styles.kbGroup}>
      <legend className={styles.kbGroupLegend}>{group.title}</legend>
      {group.subtitle && (
        <p className={styles.kbGroupSubtitle}>{group.subtitle}</p>
      )}
      <div className={styles.kbGroupBody}>
        <div className={styles.kbGroupRows}>
          {group.rows.map((row, i) => (
            <KbRow key={i} label={row.label} combos={row.combos} />
          ))}
        </div>
      </div>
    </fieldset>
  );
}

// ── Data ─────────────────────────────────────────────────────────────────────

const GROUPS: Group[] = [
  {
    title: "Default Keybinds",
    rows: [
      { label: "Show Keyboard Shortcuts List", combos: [[CMD, k("/")]] },
    ],
  },
  {
    title: "Messages",
    subtitle: "These shortcuts work when focused on a message.",
    rows: [
      { label: "Edit Message",    combos: [[k("E")]], keywords: ["edit message shortcut"] },
      { label: "Delete Message",  combos: [[DEL]] },
      { label: "Pin Message",     combos: [[k("P")]] },
      { label: "Add Reaction",    combos: [[k("+")]] },
      { label: "Reply",           combos: [[k("R")]] },
      { label: "Forward Message", combos: [[k("F")]] },
      { label: "Speak Message",   combos: [[k("S")]] },
      { label: "Copy Text",       combos: [[CMD, k("C")]] },
      { label: "Mark Unread",     combos: [[OPT, RET]] },
      { label: "Focus text area", combos: [[ESC]] },
    ],
  },
  {
    title: "Navigation",
    rows: [
      { label: "Navigate between servers",                   combos: [[CMD, OPT, UP], [CMD, OPT, DOWN]] },
      { label: "Navigate between channels",                  combos: [[OPT, UP], [OPT, DOWN]] },
      { label: "Navigate forward and backward in page history", combos: [[CMD, k("[")], [CMD, k("]")]] },
      { label: "Navigate between unread channels",           combos: [[OPT, SHIFT, UP], [OPT, SHIFT, DOWN]] },
      { label: "Navigate between unread channels with mentions", combos: [[CMD, SHIFT, OPT, UP], [CMD, SHIFT, OPT, DOWN]] },
      { label: "Navigate to current call",                   combos: [[CMD, SHIFT, OPT, k("V")]] },
      { label: "Toggle between last server and DMs",         combos: [[CMD, OPT, RIGHT]] },
      { label: "Toggle QuickSwitcher",                       combos: [[CMD, k("K")]], keywords: ["quick switcher", "cmd k"] },
      { label: "Create or join a server",                    combos: [[CMD, SHIFT, k("N")]] },
    ],
  },
  {
    title: "Drag and Drop",
    subtitle: "These shortcuts work when focused on a draggable item",
    rows: [
      { label: "Start Drag and Drop", combos: [[CMD, k("D")]] },
      { label: "Move",                combos: [[UP], [DOWN]] },
      { label: "Drop item",           combos: [[SPC], [RET]] },
      { label: "Cancel",              combos: [[ESC]] },
    ],
  },
  {
    title: "Chat",
    rows: [
      { label: "Mark server read",                          combos: [[SHIFT, ESC]] },
      { label: "Mark channel as read",                      combos: [[ESC]], keywords: ["mark read"] },
      { label: "Create a private group",                    combos: [[CMD, SHIFT, k("T")]] },
      { label: "Toggle pins pop-out",                       combos: [[CMD, k("P")]] },
      { label: "Toggle inbox pop-out",                      combos: [[CMD, k("I")]] },
      { label: "Mark top inbox channel read",               combos: [[CMD, SHIFT, k("E")]] },
      { label: "Toggle channel member list or voice text chat", combos: [[CMD, k("U")]] },
      { label: "Toggle emoji picker",                       combos: [[CMD, k("E")]], keywords: ["emoji picker shortcut"] },
      { label: "Toggle GIF picker",                         combos: [[CMD, k("G")]] },
      { label: "Toggle sticker picker",                     combos: [[CMD, k("S")]] },
      { label: "Scroll chat up or down",                    combos: [[PGU], [PGD]] },
      { label: "Jump to oldest unread message",             combos: [[SHIFT, PGU]] },
      { label: "Focus text area",                           combos: [[ANY]] },
      { label: "Upload a file",                             combos: [[CMD, SHIFT, k("U")]] },
      { label: "Copy channel link",                         combos: [[CMD, SHIFT, k("L")]] },
    ],
  },
  {
    title: "Voice and Video",
    rows: [
      { label: "Toggle mute",                              combos: [[CMD, SHIFT, k("M")]], keywords: ["mute shortcut"] },
      { label: "Toggle deafen",                            combos: [[CMD, SHIFT, k("D")]], keywords: ["deafen shortcut"] },
      { label: "Answer incoming call",                     combos: [[CMD, RET]] },
      { label: "Decline incoming call",                    combos: [[ESC]] },
      { label: "Start call in private message or group",   combos: [[SHIFT, k("'")]] },
      { label: "Toggle soundboard",                        combos: [[CMD, SHIFT, k("B")]] },
    ],
  },
  {
    title: "Miscellaneous",
    rows: [
      { label: "Get help",            combos: [[CMD, SHIFT, k("H")]] },
      { label: "Search",              combos: [[CMD, k("F")]] },
      { label: "Open context menu",   combos: [[SHIFT, F10]] },
      { label: "Listen to Lofi Beats with Wumpus", combos: [[CMD, OPT, SHIFT, k("W")]] },
    ],
  },
];

// ── Main component ────────────────────────────────────────────────────────────

export default function KeybindsContent() {
  const query = useSettingsFilterQuery();
  // When searching, keep only matching shortcuts: a group whose title matches
  // shows all its rows, otherwise only rows whose label matches; empty groups drop.
  const groups = query
    ? GROUPS.map((g) => {
        const rows = matchesQuery(query, [g.title])
          ? g.rows
          : g.rows.filter((r) => matchesQuery(query, [r.label, ...(r.keywords ?? [])]));
        return { ...g, rows };
      }).filter((g) => g.rows.length > 0)
    : GROUPS;

  return (
    <div className={styles.wrap}>
      {/* Info banner — hidden while searching (it's not a setting). */}
      {!query && (
        <div className={styles.infoBanner}>
          <InfoIcon className={styles.infoIcon} width={20} height={20} />
          <span className={styles.infoBannerText}>
            Custom keybinds are not currently supported in the browser.{" "}
            <a className={styles.infoBannerLink} href="#" onClick={(e) => e.preventDefault()}>
              Download
            </a>{" "}
            the desktop application to use custom keybinds.
          </span>
        </div>
      )}

      {/* Groups */}
      <div className={styles.groups}>
        {groups.map((g) => <KbGroup key={g.title} group={g} />)}
      </div>

      <div className={styles.spacer} />
    </div>
  );
}
