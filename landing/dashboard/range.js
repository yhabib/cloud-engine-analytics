// Date ranges, time buckets and URL parameters for the dashboard.
// Pure module: no dependencies, no DOM. Day numbers are UTC days since the Unix epoch.

const DAY_MS = 86400000;

export const RANGES = [
  { id: "7d", label: "7 days", phrase: "last 7 days", before: "the 7 days before", key: "1" },
  { id: "30d", label: "30 days", phrase: "last 30 days", before: "the 30 days before", key: "2" },
  { id: "12m", label: "12 months", phrase: "last 12 months", before: "the 12 months before", key: "3" },
];

import { METRICS, DEFAULT_METRIC } from "./metrics.js";

export const DEFAULT_RANGE = "30d";

const SPAN = { "7d": 7, "30d": 30, "12m": 365 };

const CANISTER_RE = /^[a-z2-7]{5}(-[a-z2-7]{1,5}){1,10}$/;
const SITE_RE = /^[a-z0-9-]{1,64}$/;

const dayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});
const monthFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  year: "numeric",
});
const numberFormat = new Intl.NumberFormat("en-US");

export function todayDay(nowMs = Date.now()) {
  return Math.floor(nowMs / DAY_MS);
}

export function rangeDays(rangeId, today) {
  const span = SPAN[rangeId] ?? SPAN[DEFAULT_RANGE];
  return { from: today - (span - 1), to: today };
}

export function priorDays(rangeId, today) {
  const span = SPAN[rangeId] ?? SPAN[DEFAULT_RANGE];
  const { from } = rangeDays(rangeId, today);
  return { from: from - span, to: from - 1 };
}

function monthStart(day) {
  const d = new Date(day * DAY_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / DAY_MS;
}

function nextMonthStart(day) {
  const d = new Date(day * DAY_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / DAY_MS;
}

function empty(label, start) {
  return { label, start, views: 0, sessions: 0, visitors: 0, bounces: 0 };
}

function add(bucket, row) {
  bucket.views += Number(row.views) || 0;
  bucket.sessions += Number(row.sessions) || 0;
  bucket.visitors += Number(row.visitors) || 0;
  bucket.bounces += Number(row.bounces) || 0;
}

// For 12m, `start` is the first day of the calendar month (even when the
// range begins mid-month); only days inside from..to are summed.
export function buckets(days, rangeId, from, to) {
  const rows = Array.isArray(days) ? days : [];
  const out = [];
  if (!(to >= from)) return out;
  const inRange = rows.filter((r) => r.day >= from && r.day <= to);
  const monthly = rangeId === "12m";
  const index = new Map();

  if (monthly) {
    for (let s = monthStart(from); s <= to; s = nextMonthStart(s)) {
      const b = empty(monthFormat.format(new Date(s * DAY_MS)), s);
      index.set(s, b);
      out.push(b);
    }
  } else {
    for (let d = from; d <= to; d++) {
      const b = empty(dayFormat.format(new Date(d * DAY_MS)), d);
      index.set(d, b);
      out.push(b);
    }
  }
  for (const r of inRange) add(index.get(monthly ? monthStart(r.day) : r.day), r);
  return out;
}

export function priorSeries(series, prior, rangeId) {
  if (prior == null) return null;
  const pb = buckets(prior.days, rangeId, prior.from, prior.to);
  const offset = series.length - pb.length;
  return series.map((_, i) => pb[i - offset] ?? null);
}

export function parseParams(search) {
  const params = new URLSearchParams(String(search ?? ""));
  const canister = params.get("canister");
  const site = params.get("site");
  const range = params.get("range");
  const metric = params.get("metric");
  return {
    canister: canister !== null && CANISTER_RE.test(canister) ? canister : null,
    site: site !== null && SITE_RE.test(site) ? site : null,
    range: RANGES.some((r) => r.id === range) ? range : DEFAULT_RANGE,
    metric: METRICS.some((m) => m.id === metric) ? metric : DEFAULT_METRIC,
  };
}

export function toSearch({ canister, site, range, metric } = {}) {
  const params = new URLSearchParams();
  if (canister != null) params.set("canister", canister);
  if (site != null) params.set("site", site);
  if (range != null) params.set("range", range);
  if (metric != null) params.set("metric", metric);
  const s = params.toString();
  return s ? `?${s}` : "?";
}

export function formatNumber(n) {
  return numberFormat.format(n);
}
