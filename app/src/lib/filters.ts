// Dashboard filters in the page address. Pure module, no DOM.
import { countryOf, countryPlaces, regionName, zonesOfCountry } from "./countries.ts";
import { FILTER_RANGE_TOO_LARGE } from "./errors.ts";
import { languageName } from "./languages.ts";
import { deviceName, entryRows, noneLabel, referrerName } from "./ledger.ts";
import type { EventProps, FilterOp } from "@cloud-engine-analytics/shared/api-types.ts";
import { type Conversions, type Filter, type FilterDimension, isoOfDay, type Row } from "./shared.ts";
import type { SiteState, SiteStats } from "../site/types.ts";

export const DIMENSION_LABELS: Record<Exclude<FilterDimension, `prop:${string}`>, string> = {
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
export const FILTER_DIMENSIONS: readonly FilterDimension[] = Object.keys(DIMENSION_LABELS) as FilterDimension[];
export const MAX_FILTER_KEYS = 64;
const MAX_KEY_LENGTH = 1000;

export const FILTER_DAYS_NOTICE = "Filters use the last 90 days. Remove the filters to see older days.";
// The note of a list that reads the raw hits (goals, funnels, event properties), which the canister keeps for 90 days.
// Empty when the list counts each day of the range. With no filter, that is so unless the report has an older day.
// `what` is the subject, "Goals". `from` is the first day that the list counts.
export function rawDaysNote(
  what: string,
  state: Pick<SiteState, "filters" | "from" | "range" | "filterInfo"> & { stats: Pick<SiteStats, "days"> | null },
  firstDay: number | null,
  from: number | null,
): string {
  const filtered = state.filters.length > 0;
  const shown = filtered
    ? firstDay === null ||
      (state.from !== null && firstDay > state.from) ||
      state.range === "12m" ||
      state.filterInfo?.clipped
    : state.stats?.days.some((d) => d.views > 0 && (firstDay === null || d.day < firstDay));
  if (!shown) return "";
  const start = from === null || (!filtered && firstDay === null) ? "" : `From ${isoOfDay(from)}. `;
  return start + (filtered ? FILTER_DAYS_NOTICE : `${what} count the last 90 days.`);
}
export const FILTER_PARTIAL_NOTICE =
  "Some days had more hits than the table stores, so the filtered numbers are too low.";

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

// The 15 standard dimensions in order, then the property filters by name (code unit order).
function canonical(filters: readonly Filter[]): Filter[] {
  const standard = FILTER_DIMENSIONS.flatMap((d) => filters.filter((f) => f.dimension === d));
  const props = filters
    .filter((f) => propName(f.dimension) !== null)
    .sort((a, b) => (a.dimension < b.dimension ? -1 : a.dimension > b.dimension ? 1 : 0));
  return [...standard, ...props];
}

const make = (dimension: FilterDimension, keys: string[], op?: FilterOp): Filter =>
  op && op !== "is" ? { dimension, keys, op } : { dimension, keys };

export function readFilters(search: string): Filter[] {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const byDimension = new Map<FilterDimension, { op: FilterOp; keys: string[] }>();
  for (const [name, value] of params) {
    if (!name.startsWith(PREFIX)) continue;
    const rest = name.slice(PREFIX.length);
    const dim = rest.startsWith("prop.") ? (`prop:${rest.slice(5)}` as FilterDimension) : (rest as FilterDimension);
    if (!(FILTER_DIMENSIONS.includes(dim) || propName(dim) !== null)) continue;
    const c = value[0];
    const op: FilterOp = c === "!" ? "isNot" : c === "~" ? "contains" : "is";
    const key = c === "!" || c === "~" || c === "=" ? value.slice(1) : value;
    if (!validKey(key)) continue;
    const cur = byDimension.get(dim);
    if (!cur) byDimension.set(dim, { op, keys: [key] });
    else if (cur.op === op && cur.keys.length < MAX_FILTER_KEYS && !cur.keys.includes(key)) cur.keys.push(key);
  }
  const filters: Filter[] = [];
  for (const [dimension, { op, keys }] of byDimension) if (keys.length > 0) filters.push(make(dimension, keys, op));
  return canonical(filters);
}

export function filterParams(filters: readonly Filter[]): string {
  const params = new URLSearchParams();
  for (const filter of canonical(filters)) {
    const name = propName(filter.dimension);
    const param = PREFIX + (name === null ? filter.dimension : `prop.${name}`);
    const p = filter.op === "isNot" ? "!" : filter.op === "contains" ? "~" : "";
    for (const key of filter.keys) params.append(param, p ? p + key : /^[!~=]/.test(key) ? `=${key}` : key);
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
  return canonical(keys.length > 0 ? [...kept, make(next.dimension, keys, next.op)] : kept);
}

export function removeFilter(filters: readonly Filter[], dimension: FilterDimension): Filter[] {
  return filters.filter((f) => f.dimension !== dimension);
}

const NONE: Partial<Record<FilterDimension, string>> = {
  utmSource: "No source",
  utmMedium: "No medium",
  utmCampaign: "No campaign",
  ref: "No ref",
};

export function keyText(dimension: FilterDimension, key: string): string {
  const none = NONE[dimension];
  if (none) return noneLabel(key, none);
  if (dimension === "referrer") return referrerName(key);
  if (dimension === "device") return deviceName(key);
  if (dimension === "language") return languageName(key);
  if (dimension === "country") return key === "(none)" ? "Unknown" : regionName(key);
  return key;
}

export const opText = (op?: FilterOp): "is" | "is not" | "contains" =>
  op === "isNot" ? "is not" : op === "contains" ? "contains" : "is";

export function filterLabel(filter: Filter): {
  dimension: string;
  op: "is" | "is not" | "contains";
  key: string;
} {
  const { dimension, keys } = filter;
  const op = opText(filter.op);
  if (dimension === "timeZone") {
    const found = keys.map((k) => countryOf(k));
    const first = found[0];
    if (first && found.every((c) => c && c.code === first.code)) {
      return { dimension: "Country", op, key: first.name };
    }
  }
  const name = propName(dimension);
  const label = name ?? DIMENSION_LABELS[dimension as keyof typeof DIMENSION_LABELS];
  const texts = keys.map((k) => keyText(dimension, k));
  const key = texts.length <= 3 ? texts.join(", ") : `${texts.slice(0, 3).join(", ")} and ${texts.length - 3} more`;
  return { dimension: label, op, key };
}

// One row of the filter menu: the keys it stands for, its text and its visitors.
export type FilterValue = { id: string; label: string; keys: string[]; visitors: number };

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
  else if (stats && dimension === "entryPage") for (const r of entryRows(stats.pages)) add(r.key, r.value);
  else if (stats && dimension === "timeZone") {
    for (const p of countryPlaces(stats, "timeZone").places) {
      const keys = zonesOfCountry(p.key, stats.timeZones);
      if (keys.length > 0) out.push({ id: p.key, label: p.name, keys, visitors: p.visitors });
    }
  } else if (stats && dimension === "country") {
    for (const p of countryPlaces(stats, "ip").places) add(p.key || "(none)", p.visitors);
  } else if (stats) {
    const rows = stats[(dimension === "os" ? "oses" : `${dimension}s`) as keyof SiteStats];
    if (Array.isArray(rows)) for (const r of rows as Row[]) add(r.key, r.visitors);
  }
  return out.sort((a, b) => b.visitors - a.visitors);
}

// The values whose text or id has the text in it, and their keys once each. Blank text matches all.
export function matchKeys(values: readonly FilterValue[], text: string): { values: FilterValue[]; keys: string[] } {
  const t = text.trim().toLowerCase();
  const found = values.filter((v) => `${v.label}\n${v.id}`.toLowerCase().includes(t));
  return { values: found, keys: [...new Set(found.flatMap((v) => v.keys))] };
}
