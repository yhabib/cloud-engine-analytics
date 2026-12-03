// The four dashboard metrics. Pure module: no DOM.
// A count is {views, sessions, visitors}: Stats.total or a bucket.

export const METRICS = [
  { id: "visitors", unit: "visitors", one: "visitor" },
  { id: "views", unit: "page views", one: "page view" },
  { id: "sessions", unit: "sessions", one: "session" },
  { id: "views-per-session", unit: "views per session", one: "views per session" },
];

export const DEFAULT_METRIC = "visitors";

const find = (id) => METRICS.find((m) => m.id === id) ?? METRICS[0];
const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const ratioFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function metricValue(count, id) {
  const c = count ?? {};
  const views = Number(c.views) || 0;
  const sessions = Number(c.sessions) || 0;
  if (id === "views-per-session") return sessions === 0 ? 0 : views / sessions;
  if (id === "views") return views;
  if (id === "sessions") return sessions;
  return Number(c.visitors) || 0;
}

export function formatMetric(value, id) {
  return id === "views-per-session" ? ratioFormat.format(value) : numberFormat.format(Math.round(value));
}

export function unitOf(value, id) {
  const m = find(id);
  return id !== "views-per-session" && Math.round(value) === 1 ? m.one : m.unit;
}
