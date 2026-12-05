// @ts-check
// The dashboard metrics: five, the bounce rate last.
// Pure module: no DOM.
// A count is {views, sessions, visitors, bounces}: Stats.total or a bucket.

/** @typedef {{ views: number, sessions: number, visitors: number, bounces: number }} Count */

export const METRICS = [
  { id: "visitors", unit: "visitors", one: "visitor" },
  { id: "views", unit: "page views", one: "page view" },
  { id: "sessions", unit: "sessions", one: "session" },
  { id: "views-per-session", unit: "views per session", one: "views per session" },
  { id: "bounce-rate", unit: "bounce rate", one: "bounce rate" },
];

export const DEFAULT_METRIC = "visitors";

/** @param {string | undefined} id */
const find = (id) => METRICS.find((m) => m.id === id) ?? METRICS[0];
const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const percentFormat = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 });
const ratioFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/**
 * @param {Partial<Count> | null | undefined} count
 * @param {string} [id]
 * @returns {number | null}
 */
export function metricValue(count, id) {
  const c = count ?? {};
  if (id === "bounce-rate") {
    const total = Number(c.sessions) || 0;
    return total === 0 ? null : (Number(c.bounces) || 0) / total;
  }
  const views = Number(c.views) || 0;
  const sessions = Number(c.sessions) || 0;
  if (id === "views-per-session") return sessions === 0 ? 0 : views / sessions;
  if (id === "views") return views;
  if (id === "sessions") return sessions;
  return Number(c.visitors) || 0;
}

/**
 * @param {number | null | undefined} value
 * @param {string} [id]
 * @returns {string}
 */
export function formatMetric(value, id) {
  if (value === null) return "\u2013";
  if (id === "bounce-rate") return percentFormat.format(/** @type {number} */ (value));
  return id === "views-per-session"
    ? ratioFormat.format(/** @type {number} */ (value))
    : numberFormat.format(Math.round(/** @type {number} */ (value)));
}

/**
 * @param {number | null | undefined} value
 * @param {string} [id]
 * @returns {string}
 */
export function unitOf(value, id) {
  if (id === "bounce-rate") return "bounce rate";
  const m = find(id);
  return id !== "views-per-session" && Math.round(/** @type {number} */ (value)) === 1 ? m.one : m.unit;
}
