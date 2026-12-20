import { useEffect } from "preact/hooks";
import { CUSTOM_RANGE, DEFAULT_RANGE, NOTE_RANGE, RANGES } from "../lib/shared.ts";
import type { SiteState } from "./types.ts";

function rangeOf(rangeId: string | undefined) {
  return (
    RANGES.find((r) => r.id === rangeId) ?? (RANGES.find((r) => r.id === DEFAULT_RANGE) as (typeof RANGES)[number])
  );
}

export function pageTitle({ site, rangeId }: { site?: string | null; rangeId?: string } = {}): string {
  if (!site) return "Dashboard";
  return `${site} · ${rangeOf(rangeId).label}`;
}

function periodName(rangeId: string): string {
  if (rangeId === CUSTOM_RANGE.id) return "Custom range";
  if (rangeId === NOTE_RANGE) return "Days around a note";
  return rangeOf(rangeId).label;
}

// The page heading for a screen reader, and the title of the tab. The tiles show the numbers.
export function Header({ state }: { state: SiteState }) {
  const { site, range } = state;

  useEffect(() => {
    document.title = pageTitle({ site, rangeId: range });
  }, [site, range]);

  return (
    <h1 class="visually-hidden" id="page-title">
      {site ? `${site}, ${periodName(range)}` : "Dashboard"}
    </h1>
  );
}
