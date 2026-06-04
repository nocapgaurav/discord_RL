export const DISCORD_PRESETS = ["#ec449c", "#5865f2", "#3ba55c", "#eb459e", "#faa81a"];

/** Discord's 20-swatch role / folder colour palette (2 rows of 10). Used by the
 *  Folder Settings dialog's preset grid. */
export const DISCORD_FOLDER_COLORS = [
  "#1abc9c", "#2ecc71", "#3498db", "#9b59b6", "#e91e63",
  "#f1c40f", "#e67e22", "#e74c3c", "#95a5a6", "#607d8b",
  "#11806a", "#1f8b4c", "#206694", "#71368a", "#ad1457",
  "#c27c0e", "#a84300", "#992d22", "#979c9f", "#546e7a",
];

export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  const s = max === 0 ? 0 : d / max;
  const v = max;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), v: Math.round(v * 100) };
}

export function hsvToHex(h: number, s: number, v: number): string {
  const sv = s / 100, vv = v / 100;
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return vv - vv * sv * Math.max(0, Math.min(k, 4 - k, 1));
  };
  const toHex = (x: number) => Math.round(x * 255).toString(16).padStart(2, "0");
  return `#${toHex(f(5))}${toHex(f(3))}${toHex(f(1))}`;
}

/** Reduce a CSS colour's saturation toward grey by `factor` (1 = unchanged,
 *  0 = fully grey). Handles `#rgb` / `#rrggbb` / `rgb()` / `rgba()`; preserves
 *  alpha. Returns `null` for non-colour values (gradients, `var()`, lengths) so
 *  callers can skip them. Powers Accessibility › Saturation (UI tokens only). */
export function desaturateCssColor(value: string, factor: number): string | null {
  const v = value.trim();
  let r: number, g: number, b: number, a = 1;
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    r = parseInt(h.slice(0, 2), 16);
    g = parseInt(h.slice(2, 4), 16);
    b = parseInt(h.slice(4, 6), 16);
  } else {
    const m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)\s*(?:[,/]\s*([\d.]+%?))?\s*\)$/i.exec(v);
    if (!m) return null;
    r = +m[1]; g = +m[2]; b = +m[3];
    if (m[4] != null) a = m[4].endsWith("%") ? +m[4].slice(0, -1) / 100 : +m[4];
  }
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), d = max - min;
  const l = (max + min) / 2;
  let s = 0, hue = 0;
  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) hue = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) hue = (bn - rn) / d + 2;
    else hue = (rn - gn) / d + 4;
    hue /= 6;
  }
  s *= Math.max(0, Math.min(1, factor));
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  let R: number, G: number, B: number;
  if (s === 0) {
    R = G = B = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    R = hue2rgb(p, q, hue + 1 / 3);
    G = hue2rgb(p, q, hue);
    B = hue2rgb(p, q, hue - 1 / 3);
  }
  const to = (x: number) => Math.round(x * 255);
  return a < 1 ? `rgba(${to(R)}, ${to(G)}, ${to(B)}, ${a})` : `rgb(${to(R)}, ${to(G)}, ${to(B)})`;
}

/** "#RRGGBB" → 24-bit integer (the form the backend stores role colours in).
 *  Invalid input falls back to 0 ("no colour") instead of persisting a garbage
 *  integer (e.g. `parseInt` of a malformed string). */
export function hexToInt(hex: string): number {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex.trim());
  return m ? parseInt(m[1], 16) & 0xffffff : 0;
}
