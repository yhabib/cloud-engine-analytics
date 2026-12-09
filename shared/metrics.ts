// The dashboard metrics: six, visit duration last.
// Pure module: no DOM.
// A count is {views, sessions, visitors, bounces}: Stats.total or a bucket,
// plus optional {seconds, durationSessions} for visit duration.
import type { Count as ApiCount, DayRow, DurationRow } from "./api-types.ts";

export type Count = ApiCount & { seconds?: number; durationSessions?: number };

export type DurationSummary = {
  seconds: number;
  durationSessions: number;
  firstDay: number | null;
  hasUncounted: boolean;
};

export const METRICS = [
  { id: "visitors", unit: "visitors", one: "visitor" },
  { id: "views", unit: "page views", one: "page view" },
  { id: "sessions", unit: "sessions", one: "session" },
  { id: "views-per-session", unit: "views per session", one: "views per session" },
  { id: "bounce-rate", unit: "bounce rate", one: "bounce rate" },
  { id: "visit-duration", unit: "visit duration", one: "visit duration" },
];

export const DEFAULT_METRIC = "visitors";

const find = (id: string | undefined) => METRICS.find((m) => m.id === id) ?? METRICS[0];
const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const percentFormat = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 });
const ratioFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function durationTotals(
  days: readonly DayRow[] | null | undefined,
  durations: readonly DurationRow[] | null | undefined,
): DurationSummary {
  const dRows = Array.isArray(durations) ? durations : [];
  if (dRows.length === 0) {
    return { seconds: 0, durationSessions: 0, firstDay: null, hasUncounted: false };
  }
  const byDay = new Map<number, number>();
  let firstDay: number | null = null;
  for (const r of dRows) {
    byDay.set(r.day, Number(r.seconds) || 0);
    if (firstDay === null || r.day < firstDay) firstDay = r.day;
  }
  let seconds = 0;
  let durationSessions = 0;
  let hasUncounted = false;
  for (const d of Array.isArray(days) ? days : []) {
    const sec = byDay.get(d.day);
    if (sec !== undefined) {
      seconds += sec;
      durationSessions += Number(d.sessions) || 0;
    } else if ((Number(d.sessions) || 0) > 0) {
      hasUncounted = true;
    }
  }
  return { seconds, durationSessions, firstDay, hasUncounted };
}

export function metricValue(count: Partial<Count> | null | undefined, id?: string): number | null {
  const c = count ?? {};
  if (id === "bounce-rate") {
    const total = Number(c.sessions) || 0;
    return total === 0 ? null : (Number(c.bounces) || 0) / total;
  }
  if (id === "visit-duration") {
    const total = Number(c.durationSessions) || 0;
    return total === 0 ? null : (Number(c.seconds) || 0) / total;
  }
  const views = Number(c.views) || 0;
  const sessions = Number(c.sessions) || 0;
  if (id === "views-per-session") return sessions === 0 ? 0 : views / sessions;
  if (id === "views") return views;
  if (id === "sessions") return sessions;
  return Number(c.visitors) || 0;
}

export function formatMetric(value: number | null | undefined, id?: string): string {
  if (value === null || value === undefined) return "–";
  if (id === "bounce-rate") return percentFormat.format(value);
  if (id === "visit-duration") {
    const total = Math.max(0, Math.round(value));
    if (total < 60) return `${total}s`;
    if (total < 3600) {
      const m = Math.floor(total / 60);
      const s = total % 60;
      return `${m}m ${String(s).padStart(2, "0")}s`;
    }
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    return `${h}h ${String(m).padStart(2, "0")}m`;
  }
  return id === "views-per-session" ? ratioFormat.format(value) : numberFormat.format(Math.round(value));
}

export function unitOf(value: number | null | undefined, id?: string): string {
  if (id === "bounce-rate") return "bounce rate";
  if (id === "visit-duration") return "visit duration";
  const m = find(id);
  return id !== "views-per-session" && Math.round(value as number) === 1 ? m.one : m.unit;
}
