// Dashboard filters in the page address. Pure module, no DOM.
import { countryOf } from "./countries.ts";
import { languageName } from "./languages.ts";
import { deviceName, noneLabel, referrerName } from "./ledger.ts";
import type { Filter, FilterDimension } from "./shared.ts";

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

export function readFilters(search: string): Filter[] {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const byDimension = new Map<FilterDimension, string[]>();
  for (const [name, value] of params) {
    if (!name.startsWith(PREFIX)) continue;
    const dimension = name.slice(PREFIX.length) as FilterDimension;
    if (!FILTER_DIMENSIONS.includes(dimension) || !validKey(value)) continue;
    const keys = byDimension.get(dimension) ?? [];
    byDimension.set(dimension, keys);
    if (keys.length < MAX_FILTER_KEYS && !keys.includes(value)) keys.push(value);
  }
  const filters: Filter[] = [];
  for (const dimension of FILTER_DIMENSIONS) {
    const keys = byDimension.get(dimension);
    if (keys && keys.length > 0) filters.push({ dimension, keys });
  }
  return filters;
}

export function filterParams(filters: readonly Filter[]): string {
  const params = new URLSearchParams();
  for (const dimension of FILTER_DIMENSIONS) {
    const filter = filters.find((f) => f.dimension === dimension);
    if (!filter) continue;
    for (const key of filter.keys) params.append(PREFIX + dimension, key);
  }
  return params.toString();
}

export function withFilters(path: string, filters: readonly Filter[]): string {
  const query = filterParams(filters);
  if (!query) return path;
  return path + (path.includes("?") ? "&" : "?") + query;
}

export function setFilter(filters: readonly Filter[], next: Filter): Filter[] {
  const keys = [...new Set(next.keys)].slice(0, MAX_FILTER_KEYS);
  const kept = filters.filter((f) => f.dimension !== next.dimension);
  const all = keys.length > 0 ? [...kept, { dimension: next.dimension, keys }] : kept;
  return FILTER_DIMENSIONS.flatMap((d) => all.filter((f) => f.dimension === d));
}

export function removeFilter(filters: readonly Filter[], dimension: FilterDimension): Filter[] {
  return filters.filter((f) => f.dimension !== dimension);
}

const DIMENSION_LABELS: Record<Exclude<FilterDimension, "timeZone">, string> = {
  path: "Page",
  referrer: "Referrer",
  utmSource: "Source",
  utmMedium: "Medium",
  utmCampaign: "Campaign",
  ref: "Ref",
  device: "Screen",
  browser: "Browser",
  os: "System",
  language: "Language",
  event: "Event",
  goal: "Goal",
};

function keyText(dimension: FilterDimension, key: string): string {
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
    default:
      return key;
  }
}

export function filterLabel(filter: Filter): { dimension: string; key: string } {
  const { dimension, keys } = filter;
  if (dimension === "timeZone") {
    const found = keys.map((k) => countryOf(k));
    const first = found[0];
    if (first && found.every((c) => c && c.code === first.code)) {
      return { dimension: "Country", key: first.name };
    }
  }
  const label = dimension === "timeZone" ? "Time zone" : DIMENSION_LABELS[dimension];
  const texts = keys.map((k) => keyText(dimension, k));
  const key = texts.length <= 3 ? texts.join(", ") : `${texts.slice(0, 3).join(", ")} and ${texts.length - 3} more`;
  return { dimension: label, key };
}
