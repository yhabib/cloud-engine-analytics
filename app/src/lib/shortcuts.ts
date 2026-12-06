// The single-key shortcuts of the site page. Pure: no DOM.
import { RANGES } from "./shared.ts";

export const SHORTCUT_STORE_KEY = "dash-shortcuts";

// What a key press does: open a menu, a range, a chart step, and so on.
export type ShortcutAction = string;

// The ranges take their letter from RANGES; the digits are extra ways to a range.
const FIXED: Record<string, ShortcutAction> = {
  s: "site",
  c: "metric",
  u: "custom",
  1: "7d",
  2: "30d",
  3: "12m",
  arrowleft: "prev",
  arrowright: "next",
  escape: "escape",
  "?": "help",
  "/": "search",
};

export const KEYS: Readonly<Record<string, ShortcutAction>> = Object.freeze({
  ...Object.fromEntries(RANGES.map((r) => [r.key.toLowerCase(), r.id])),
  ...FIXED,
});

// The part of a keyboard event that decides; a DOM event fits.
export type KeyEventLike = {
  key?: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  defaultPrevented?: boolean;
  target?: unknown;
};

type TargetLike = {
  tagName?: unknown;
  isContentEditable?: unknown;
  getAttribute?: (name: string) => string | null;
};

export function isTextTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const t = target as TargetLike;
  const tag = String(t.tagName ?? "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (t.isContentEditable === true) return true;
  const attr = typeof t.getAttribute === "function" ? t.getAttribute("contenteditable") : null;
  return attr !== null && attr !== undefined && attr !== "false";
}

// The action of a key press, or null. With singleKeys off, only the keys that are not one character count.
export function shortcutOf(
  event: KeyEventLike,
  { singleKeys = true }: { singleKeys?: boolean } = {},
): ShortcutAction | null {
  if (!event || event.defaultPrevented) return null;
  if (event.metaKey || event.ctrlKey || event.altKey) return null;
  if (isTextTarget(event.target)) return null;
  const raw = String(event.key ?? "");
  if (!singleKeys && [...raw].length === 1) return null;
  const key = raw.toLowerCase();
  return Object.hasOwn(KEYS, key) ? (KEYS[key] ?? null) : null;
}

// The rows of the help dialog: a label and the keys.
export const SHORTCUT_ROWS: readonly (readonly [string, readonly string[]])[] = [
  ["Change the site", ["S"]],
  ["Change the metric", ["C"]],
  ["Realtime, today, yesterday", ["R", "D", "E"]],
  ["Last 7 days, last 30 days", ["W", "T"]],
  ["Month to date, last 12 months", ["M", "L"]],
  ["Last 7 days, 30 days, 12 months", ["1", "2", "3"]],
  ["Custom range", ["U"]],
  ["Read one bar", ["←", "→"]],
  ["Back to the total", ["Esc"]],
  ["Search sites", ["/"]],
  ["Show this list", ["?"]],
];

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem"> | null | undefined;

export function readSingleKeys(store: Store): boolean {
  try {
    return store?.getItem(SHORTCUT_STORE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function writeSingleKeys(store: Store, on: boolean): void {
  try {
    if (on) store?.removeItem(SHORTCUT_STORE_KEY);
    else store?.setItem(SHORTCUT_STORE_KEY, "off");
  } catch {
    // storage unavailable: the choice lasts for this page only
  }
}
