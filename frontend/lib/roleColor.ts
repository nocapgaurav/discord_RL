/** Role-colour helpers. The backend stores a role's colour as an INTEGER
 *  (`color`), where `0` means "no colour" — the member's name then renders in
 *  the default text colour, NOT black. Convert to/from the `#RRGGBB` hex the
 *  colour pickers and CSS consume. */

export function roleColorHex(color: number | null | undefined): string | null {
  if (!color) return null; // 0 / null / undefined → no custom colour
  return `#${(color & 0xffffff).toString(16).padStart(6, "0")}`;
}

/** Generic hex → int lives in `lib/colorUtils` (shared hex math); re-exported
 *  here for role-domain callers. */
export { hexToInt } from "@/lib/colorUtils";
