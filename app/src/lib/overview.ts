import type { HourRow, SiteHours } from "./shared.ts";

export type Totals = { visitors: number; sessions: number; views: number };
export type MetricSummary = { value: number; previous: number; change: number | null };
export type SiteSummary = {
  site: string;
  series: number[];
  visitors: number;
  previousVisitors: number;
  change: number | null;
  views: number;
  previousViews: number;
  silent: boolean;
  // No page view in the whole range of the overview.
  isNewSite: boolean;
  host?: string;
};
export type AllSummary = {
  series: number[];
  visitors: MetricSummary;
  sessions: MetricSummary;
  views: MetricSummary;
  viewsPerSession: MetricSummary;
};
export type SortId = "visitors" | "change" | "name";
export type ChangeDirection = "new" | "up" | "down" | "flat";

export const SORTS: readonly { id: SortId; label: string }[] = [
  { id: "visitors", label: "Most visitors" },
  { id: "change", label: "Biggest change" },
  { id: "name", label: "Name" },
];
export const DEFAULT_SORT: SortId = "visitors";

// The days of hourly totals that the canister keeps (`keptHours` in canister/src/Hourly.mo).
export const OVERVIEW_DAYS = 8;
// With fewer page views in the 24 hours before, a day with none is normal and not a sign of a broken tag.
export const SILENT_MIN_VIEWS = 20;

const HOUR_MS = 3600000;

export function overviewRange(nowMs: number): { fromHour: number; toHour: number } {
  const toHour = Math.floor(nowMs / HOUR_MS);
  return { fromHour: toHour - OVERVIEW_DAYS * 24 + 1, toHour };
}

export function changePercent(previous: number, current: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 100);
}

export function formatChange(p: number): string {
  return `${Math.abs(p)}%`;
}

export function changeDirection(p: number | null): ChangeDirection {
  if (p === null) return "new";
  return p > 0 ? "up" : p < 0 ? "down" : "flat";
}

export const formatCount = new Intl.NumberFormat("en-US").format;

export function hourLabel(toHour: number, index: number): string {
  const utc = (offset: number) => `${String((((toHour - 23 + offset) % 24) + 24) % 24).padStart(2, "0")}:00`;
  return index === 23 ? `${utc(index)}, this hour so far` : `${utc(index)} to ${utc(index + 1)}`;
}

// The line under the title of the index: the count of sites, the visitors, and the change as a number.
export function siteSummary(sites: number, visitors: MetricSummary) {
  const { value, change } = visitors;
  return {
    text: `${formatCount(sites)} ${sites === 1 ? "site" : "sites"}, ${formatCount(value)} ${value === 1 ? "visitor" : "visitors"} in the last 24 hours.`,
    // "Up", "Down" or "" for no change; null when the 24 hours before have no visitors.
    word: change === null ? null : change > 0 ? "Up" : change < 0 ? "Down" : "",
    change: change === null ? null : formatChange(change),
    direction: changeDirection(change),
  };
}

const zeroTotals = (): Totals => ({ visitors: 0, sessions: 0, views: 0 });

// Aggregates the rows of one entry into a 24-point series and window sums.
function windows(hours: readonly HourRow[], toHour: number) {
  const series = new Array<number>(24).fill(0);
  const last = zeroTotals();
  const prev = zeroTotals();
  for (const row of hours) {
    const offset = row.hour - (toHour - 23);
    if (offset >= 0 && offset < 24) {
      series[offset] += row.visitors;
      last.visitors += row.visitors;
      last.sessions += row.sessions;
      last.views += row.views;
    } else if (offset >= -24 && offset < 0) {
      prev.visitors += row.visitors;
      prev.sessions += row.sessions;
      prev.views += row.views;
    }
  }
  return { series, last, prev };
}

export function isTrackerSilent(previousViews: number, views: number): boolean {
  return previousViews >= SILENT_MIN_VIEWS && views === 0;
}

function metric(value: number, previous: number): MetricSummary {
  return { value, previous, change: changePercent(previous, value) };
}

export function summarize(entries: readonly SiteHours[], toHour: number): { sites: SiteSummary[]; all: AllSummary } {
  const all = { series: new Array<number>(24).fill(0), last: zeroTotals(), prev: zeroTotals() };
  const sites: SiteSummary[] = entries.map(({ site, hours }) => {
    const w = windows(hours, toHour);
    w.series.forEach((v, i) => {
      all.series[i] += v;
    });
    for (const k of ["visitors", "sessions", "views"] as const) {
      all.last[k] += w.last[k];
      all.prev[k] += w.prev[k];
    }
    return {
      site,
      series: w.series,
      visitors: w.last.visitors,
      previousVisitors: w.prev.visitors,
      change: changePercent(w.prev.visitors, w.last.visitors),
      views: w.last.views,
      previousViews: w.prev.views,
      silent: isTrackerSilent(w.prev.views, w.last.views),
      isNewSite: !hours.some((row) => row.views > 0),
    };
  });
  const ratio = (m: Totals) => (m.sessions === 0 ? 0 : m.views / m.sessions);
  return {
    sites,
    all: {
      series: all.series,
      visitors: metric(all.last.visitors, all.prev.visitors),
      sessions: metric(all.last.sessions, all.prev.sessions),
      views: metric(all.last.views, all.prev.views),
      viewsPerSession: metric(ratio(all.last), ratio(all.prev)),
    },
  };
}

export function filterSites<T extends { site: string; host?: string }>(sites: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (q === "") return [...sites];
  return sites.filter((s) => s.site.toLowerCase().includes(q) || s.host?.toLowerCase().includes(q));
}

const byName = (a: { site: string }, b: { site: string }) => (a.site < b.site ? -1 : a.site > b.site ? 1 : 0);

export function sortSites<T extends { site: string; visitors: number; change?: number | null; isNewSite?: boolean }>(
  sites: readonly T[],
  sortId: string,
): T[] {
  const magnitude = (site: T) => (site.change == null ? -1 : Math.abs(site.change));
  return [...sites].sort((a, b) => {
    const newLast = Number(!!a.isNewSite) - Number(!!b.isNewSite);
    if (newLast || sortId === "name") return newLast || byName(a, b);
    const rank = sortId === "change" ? magnitude(b) - magnitude(a) : b.visitors - a.visitors;
    return rank || byName(a, b);
  });
}
