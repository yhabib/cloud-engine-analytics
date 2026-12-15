// Dashboard filters in the page address. Pure module, no DOM.
import { countryOf, countryPlaces, regionName, zonesOfCountry } from "./countries.ts";
import { languageName } from "./languages.ts";
import { deviceName, noneLabel, referrerName } from "./ledger.ts";
import type { EventProps } from "@cloud-engine-analytics/shared/api-types.ts";
import type { Conversions, Filter, FilterDimension, Row } from "./shared.ts";
import type { SiteStats } from "../site/types.ts";

export const FILTER_DIMENSIONS: readonly FilterDimension[] = [
  "path",
  "referrer",
  "utmSource",
  "utmMedium",
  "utmCampaign",
  "ref",
  "device",
  "browser",
  "os",
  "language",
  "timeZone",
  "country",
  "event",
  "goal",
];
export const MAX_FILTER_KEYS = 64;
const MAX_KEY_LENGTH = 1000;

export const FILTER_DAYS_NOTICE = "Filters use the last 90 days. Remove the filters to see older days.";
export const FILTER_PARTIAL_NOTICE =
  "Some days had more hits than the table stores, so the filtered numbers are too low.";
export const FILTER_RANGE_TOO_LARGE = "This range holds too many hits for a filter. Select a shorter range.";

const PREFIX = "f.";

function validKey(key: string): boolean {
  if (key.length < 1 || key.length > MAX_KEY_LENGTH) return false;
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i);
    if (c < 0x20 || c === 0x7f) return false;
  }
  return true;
}

const PROP_PREFIX = "prop:";
const PROP_NAME = /^[A-Za-z0-9_]{1,32}$/;

// The property name of a `prop:<name>` dimension, or null for any other or an invalid one.
function propName(dimension: string): string | null {
  if (!dimension.startsWith(PROP_PREFIX)) return null;
  const name = dimension.slice(PROP_PREFIX.length);
  return PROP_NAME.test(name) ? name : null;
}

// The 14 standard dimensions in order, then the property filters by name (code unit order).
function canonical(filters: readonly Filter[]): Filter[] {
  const standard = FILTER_DIMENSIONS.flatMap((d) => filters.filter((f) => f.dimension === d));
  const props = filters
    .filter((f) => propName(f.dimension) !== null)
    .sort((a, b) => (a.dimension < b.dimension ? -1 : a.dimension > b.dimension ? 1 : 0));
  return [...standard, ...props];
}

export function readFilters(search: string): Filter[] {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const byDimension = new Map<FilterDimension, string[]>();
  for (const [name, value] of params) {
    if (!name.startsWith(PREFIX)) continue;
    const rest = name.slice(PREFIX.length);
    const dim = rest.startsWith("prop.") ? (`prop:${rest.slice(5)}` as FilterDimension) : (rest as FilterDimension);
    if (!(FILTER_DIMENSIONS.includes(dim) || propName(dim) !== null) || !validKey(value)) continue;
    const keys = byDimension.get(dim) ?? [];
    byDimension.set(dim, keys);
    if (keys.length < MAX_FILTER_KEYS && !keys.includes(value)) keys.push(value);
  }
  const filters: Filter[] = [];
  for (const [dimension, keys] of byDimension) if (keys.length > 0) filters.push({ dimension, keys });
  return canonical(filters);
}

export function filterParams(filters: readonly Filter[]): string {
  const params = new URLSearchParams();
  for (const filter of canonical(filters)) {
    const name = propName(filter.dimension);
    const param = PREFIX + (name === null ? filter.dimension : `prop.${name}`);
    for (const key of filter.keys) params.append(param, key);
  }
  return params.toString();
}

export function withFilters(path: string, filters: readonly Filter[]): string {
  const query = filterParams(filters);
  if (!query) return path;
  return path + (path.includes("?") ? "&" : "?") + query;
}

export function setFilter(filters: readonly Filter[], next: Filter): Filter[] {
  const isProp = next.dimension.startsWith(PROP_PREFIX);
  if (isProp && propName(next.dimension) === null) return [...filters];
  const keys = [...new Set(next.keys)].slice(0, MAX_FILTER_KEYS);
  const kept = filters.filter((f) => f.dimension !== next.dimension);
  return canonical(keys.length > 0 ? [...kept, { dimension: next.dimension, keys }] : kept);
}

export function removeFilter(filters: readonly Filter[], dimension: FilterDimension): Filter[] {
  return filters.filter((f) => f.dimension !== dimension);
}

const DIMENSION_LABELS: Record<Exclude<FilterDimension, `prop:${string}`>, string> = {
  path: "Page",
  entryPage: "Entry page",
  referrer: "Referrer",
  utmSource: "Source",
  utmMedium: "Medium",
  utmCampaign: "Campaign",
  ref: "Ref",
  device: "Screen",
  browser: "Browser",
  os: "System",
  language: "Language",
  timeZone: "Time zone",
  country: "Country",
  event: "Event",
  goal: "Goal",
};

export function keyText(dimension: FilterDimension, key: string): string {
  switch (dimension) {
    case "referrer":
      return referrerName(key);
    case "utmSource":
      return noneLabel(key, "No source");
    case "utmMedium":
      return noneLabel(key, "No medium");
    case "utmCampaign":
      return noneLabel(key, "No campaign");
    case "ref":
      return noneLabel(key, "No ref");
    case "device":
      return deviceName(key);
    case "language":
      return languageName(key);
    case "country":
      return key === "(none)" ? "Unknown" : regionName(key);
    default:
      return key;
  }
}

export function filterLabel(filter: Filter): {
  dimension: string;
  key: string;
} {
  const { dimension, keys } = filter;
  if (dimension === "timeZone") {
    const found = keys.map((k) => countryOf(k));
    const first = found[0];
    if (first && found.every((c) => c && c.code === first.code)) {
      return { dimension: "Country", key: first.name };
    }
  }
  const name = propName(dimension);
  const label = name ?? DIMENSION_LABELS[dimension as keyof typeof DIMENSION_LABELS];
  const texts = keys.map((k) => keyText(dimension, k));
  const key = texts.length <= 3 ? texts.join(", ") : `${texts.slice(0, 3).join(", ")} and ${texts.length - 3} more`;
  return { dimension: label, key };
}

// One row of the filter menu: the keys it stands for, its text and its visitors.
export type FilterValue = { id: string; label: string; keys: string[]; visitors: number };

const ROWS: Partial<Record<FilterDimension, keyof SiteStats>> = {
  path: "paths",
  referrer: "referrers",
  utmSource: "utmSources",
  utmMedium: "utmMediums",
  utmCampaign: "utmCampaigns",
  ref: "refs",
  device: "devices",
  browser: "browsers",
  os: "oses",
  language: "languages",
};

// The loaded values of one dimension, most visitors first.
export function valuesOf(
  source: { stats: SiteStats | null; goals: Conversions | null; props: EventProps | null },
  dimension: FilterDimension,
): FilterValue[] {
  const { stats, goals, props } = source;
  const out: FilterValue[] = [];
  const add = (key: string, visitors: number) =>
    out.push({ id: key, label: keyText(dimension, key), keys: [key], visitors });
  const name = propName(dimension);
  if (name !== null) for (const v of props?.props.find((p) => p.name === name)?.values ?? []) add(v.value, v.visitors);
  else if (dimension === "event") for (const e of stats?.events ?? []) add(e.name, e.visitors);
  else if (dimension === "goal") for (const g of goals?.goals ?? []) add(g.name, g.visitors);
  else if (stats && dimension === "timeZone") {
    for (const p of countryPlaces(stats, "timeZone").places) {
      const keys = zonesOfCountry(p.key, stats.timeZones);
      if (keys.length > 0) out.push({ id: p.key, label: p.name, keys, visitors: p.visitors });
    }
  } else if (stats && dimension === "country") {
    for (const p of countryPlaces(stats, "ip").places) add(p.key || "(none)", p.visitors);
  } else if (stats && ROWS[dimension]) for (const r of stats[ROWS[dimension]] as Row[]) add(r.key, r.visitors);
  return out.sort((a, b) => b.visitors - a.visitors);
}

// The values whose text or id has the text in it, and their keys once each. Blank text matches all.
export function matchKeys(values: readonly FilterValue[], text: string): { values: FilterValue[]; keys: string[] } {
  const t = text.trim().toLowerCase();
  const found = values.filter((v) => `${v.label}\n${v.id}`.toLowerCase().includes(t));
  return { values: found, keys: [...new Set(found.flatMap((v) => v.keys))] };
}
