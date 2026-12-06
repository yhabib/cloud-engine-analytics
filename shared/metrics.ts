// The dashboard metrics: five, the bounce rate last.
// Pure module: no DOM.
// A count is {views, sessions, visitors, bounces}: Stats.total or a bucket.
import type { Count } from "./api-types.ts";

export type { Count };

export const METRICS = [
  { id: "visitors", unit: "visitors", one: "visitor" },
  { id: "views", unit: "page views", one: "page view" },
  { id: "sessions", unit: "sessions", one: "session" },
  { id: "views-per-session", unit: "views per session", one: "views per session" },
  { id: "bounce-rate", unit: "bounce rate", one: "bounce rate" },
];

export const DEFAULT_METRIC = "visitors";

const find = (id: string | undefined) => METRICS.find((m) => m.id === id) ?? METRICS[0];
const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const percentFormat = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 });
const ratioFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function metricValue(count: Partial<Count> | null | undefined, id?: string): number | null {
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

export function formatMetric(value: number | null | undefined, id?: string): string {
  if (value === null) return "–";
  if (id === "bounce-rate") return percentFormat.format(value as number);
  return id === "views-per-session"
    ? ratioFormat.format(value as number)
    : numberFormat.format(Math.round(value as number));
}

export function unitOf(value: number | null | undefined, id?: string): string {
  if (id === "bounce-rate") return "bounce rate";
  const m = find(id);
  return id !== "views-per-session" && Math.round(value as number) === 1 ? m.one : m.unit;
}
