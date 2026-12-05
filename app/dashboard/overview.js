// @ts-check
/** @typedef {import("./types.js").HourRow} HourRow */
/** @typedef {import("./types.js").SiteHours} SiteHours */
/** @typedef {{ visitors: number, sessions: number, views: number }} Totals */
/** @typedef {{ value: number, previous: number, change: number | null }} MetricSummary */
/**
 * @typedef {{
 *   site: string,
 *   series: number[],
 *   visitors: number,
 *   previousVisitors: number,
 *   change: number | null,
 *   views: number,
 *   previousViews: number,
 *   silent: boolean
 * }} SiteSummary
 */
/**
 * @typedef {{
 *   series: number[],
 *   visitors: MetricSummary,
 *   sessions: MetricSummary,
 *   views: MetricSummary,
 *   viewsPerSession: MetricSummary
 * }} AllSummary
 */

export const SORTS = [
  { id: "visitors", label: "Most visitors" },
  { id: "name", label: "Name" },
];
export const DEFAULT_SORT = "visitors";

const HOUR_MS = 3600000;

/** @param {number} nowMs */
export function overviewRange(nowMs) {
  const toHour = Math.floor(nowMs / HOUR_MS);
  return { fromHour: toHour - 47, toHour };
}

/**
 * @param {number} previous
 * @param {number} current
 * @returns {number | null}
 */
export function changePercent(previous, current) {
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / previous) * 100);
}

/** @param {number} p */
export function formatChange(p) {
  return `${Math.abs(p)}%`;
}

/**
 * @param {number | null} p
 * @returns {"new" | "up" | "down" | "flat"}
 */
export function changeDirection(p) {
  if (p === null) return "new";
  return p > 0 ? "up" : p < 0 ? "down" : "flat";
}

const compact = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** @param {number} n */
export function formatCompact(n) {
  if (n < 1000) return String(Math.round(n));
  return compact.format(n).replace("K", "k");
}

/** @param {number} x */
export function formatRatio(x) {
  return x.toFixed(1);
}

/** @param {number} n */
export function visitorsLabel(n) {
  return n === 1 ? "visitor in last 24h" : "visitors in last 24h";
}

/** @returns {Totals} */
const ZERO = () => ({ visitors: 0, sessions: 0, views: 0 });

// Aggregates the rows of one entry into 24-point series and window sums.
/**
 * @param {HourRow[]} hours
 * @param {number} toHour
 */
function windows(hours, toHour) {
  /** @type {number[]} */
  const series = new Array(24).fill(0);
  const last = ZERO();
  const prev = ZERO();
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

/**
 * @param {number} previousViews
 * @param {number} views
 */
export function isTrackerSilent(previousViews, views) {
  return previousViews > 0 && views === 0;
}

/**
 * @param {number} value
 * @param {number} previous
 * @returns {MetricSummary}
 */
function metric(value, previous) {
  return { value, previous, change: changePercent(previous, value) };
}

/**
 * @param {SiteHours[]} entries
 * @param {number} toHour
 * @returns {{ sites: SiteSummary[], all: AllSummary }}
 */
export function summarize(entries, toHour) {
  const all = { series: /** @type {number[]} */ (new Array(24).fill(0)), last: ZERO(), prev: ZERO() };
  const sites = entries.map(({ site, hours }) => {
    const w = windows(hours, toHour);
    w.series.forEach((v, i) => {
      all.series[i] += v;
    });
    for (const k of /** @type {(keyof Totals)[]} */ (Object.keys(all.last))) {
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
    };
  });
  /** @param {Totals} m */
  const ratio = (m) => (m.sessions === 0 ? 0 : m.views / m.sessions);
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

/**
 * @template {{ site: string }} T
 * @param {T[]} sites
 * @param {string} query
 * @returns {T[]}
 */
export function filterSites(sites, query) {
  const q = query.trim().toLowerCase();
  if (q === "") return sites;
  return sites.filter((s) => s.site.toLowerCase().includes(q));
}

/**
 * @param {{ site: string }} a
 * @param {{ site: string }} b
 */
const byName = (a, b) => (a.site < b.site ? -1 : a.site > b.site ? 1 : 0);

/**
 * @template {{ site: string, visitors: number }} T
 * @param {T[]} sites
 * @param {string} sortId
 * @returns {T[]}
 */
export function sortSites(sites, sortId) {
  const copy = [...sites];
  if (sortId === "name") return copy.sort(byName);
  return copy.sort((a, b) => b.visitors - a.visitors || byName(a, b));
}
