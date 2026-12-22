// The rows that explain a change: for each key of each list, the visitors now minus the visitors before.
import type { ChangeStats } from "./changes.ts";
import { countryPlaces } from "./countries.ts";
import { deviceName, isDirect, referrerName } from "./ledger.ts";
import type { FilterDimension, Row } from "./shared.ts";

export type MoverDimension = Extract<
  FilterDimension,
  "referrer" | "path" | "utmSource" | "country" | "device" | "browser" | "os"
>;

export type Mover = {
  dimension: MoverDimension;
  // The raw key of the row, for the filter.
  key: string;
  label: string;
  delta: number;
  current: number;
  previous: number;
};

type Lists = Pick<ChangeStats, "referrers" | "paths" | "utmSources" | "countries" | "devices" | "browsers" | "oses">;
type MoverLists = Lists & { total?: { visitors?: unknown } | null };

let regions: Intl.DisplayNames | undefined;
function countryName(code: string): string {
  try {
    regions ??= new Intl.DisplayNames(["en"], { type: "region" });
    return regions.of(code) || code;
  } catch {
    return code;
  }
}

const same = (key: string) => key;

// The order breaks a tie: a source explains more than a browser.
const LISTS: readonly [MoverDimension, keyof Lists, string, (key: string) => string][] = [
  ["referrer", "referrers", "Referrer", referrerName],
  ["path", "paths", "Page", same],
  ["utmSource", "utmSources", "Source", same],
  ["country", "countries", "Country", countryName],
  ["device", "devices", "Screen", deviceName],
  ["browser", "browsers", "Browser", same],
  ["os", "oses", "System", same],
];

export const MOVER_DIMENSIONS: Readonly<Record<MoverDimension, string>> = Object.fromEntries(
  LISTS.map(([dimension, , name]) => [dimension, name]),
) as Record<MoverDimension, string>;

// "(none)" and "(other)" name no real row. Only the referrers keep "(none)": it is the direct traffic.
const skipped = (dimension: MoverDimension, key: string) =>
  key === "(other)" || (isDirect(key) && dimension !== "referrer");

const visitors = (rows: readonly Row[] | null | undefined): Map<string, number> => {
  const out = new Map<string, number>();
  for (const row of rows ?? []) out.set(row.key, (out.get(row.key) ?? 0) + (Number(row.visitors) || 0));
  return out;
};

// The keys that moved, largest change first. A key in one period only counts as 0 in the other.
// Ties keep the order of the lists, then the order of the rows (current rows first).
export function movers(current: MoverLists, previous: MoverLists, limit = Number.POSITIVE_INFINITY): Mover[] {
  const out: Mover[] = [];
  // The country rows come from the IP. They count as movers only when the IP gives the country of half of the
  // visitors or more in both periods: with less, a change is a change of the coverage, and Locations shows the
  // time zone countries.
  const countries = countryPlaces(current).source === "ip" && countryPlaces(previous).source === "ip";
  for (const [dimension, list, , labelOf] of LISTS) {
    if (dimension === "country" && !countries) continue;
    const now = visitors(current[list]);
    const before = visitors(previous[list]);
    for (const key of new Set([...now.keys(), ...before.keys()])) {
      if (skipped(dimension, key)) continue;
      const cur = now.get(key) ?? 0;
      const prev = before.get(key) ?? 0;
      if (cur === prev) continue;
      out.push({ dimension, key, label: labelOf(key), delta: cur - prev, current: cur, previous: prev });
    }
  }
  return out
    .map((mover, index) => ({ mover, index }))
    .sort((a, b) => Math.abs(b.mover.delta) - Math.abs(a.mover.delta) || a.index - b.index)
    .slice(0, Math.max(0, limit))
    .map(({ mover }) => mover);
}

// "+1,212" or "−310", with a real minus sign.
export function signed(delta: number): string {
  const text = Math.abs(delta).toLocaleString("en-US", { maximumFractionDigits: 0 });
  return delta < 0 ? `−${text}` : `+${text}`;
}
