// The range keys of the panel. No DOM globals: the event is passed in.
import type { PanelRange } from "./render.ts";

export interface KeyEventLike {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  target?: unknown;
}

const FORM_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

function typing(target: unknown): boolean {
  const t = target as { tagName?: string; isContentEditable?: boolean } | null | undefined;
  if (!t) return false;
  return FORM_TAGS.has(String(t.tagName).toUpperCase()) || t.isContentEditable === true;
}

/** w/W is 7d, t/T is 30d; null for other keys, modifiers and typing targets. */
export function rangeForKey(event: KeyEventLike): PanelRange | null {
  if (event.metaKey || event.ctrlKey || event.altKey || typing(event.target)) return null;
  const key = event.key.toLowerCase();
  return key === "w" ? "7d" : key === "t" ? "30d" : null;
}
