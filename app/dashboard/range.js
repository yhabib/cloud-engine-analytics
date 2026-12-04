// Date ranges, time buckets and URL parameters for the dashboard.
// Pure module: no dependencies, no DOM. Day numbers are UTC days since the Unix epoch.

const DAY_MS = 86400000;

export const RANGES = [
  { id: "realtime", label: "Realtime", key: "R", group: 1, phrase: "so far today" },
  { id: "today", label: "Today", key: "D", group: 1, phrase: "today" },
  { id: "yesterday", label: "Yesterday", key: "E", group: 1, phrase: "yesterday" },
  { id: "7d", label: "Last 7 days", key: "W", group: 2, phrase: "last 7 days" },
  { id: "30d", label: "Last 30 days", key: "T", group: 2, phrase: "last 30 days" },
  { id: "mtd", label: "Month to date", key: "M", group: 3, phrase: "this month" },
  { id: "12m", label: "Last 12 months", key: "L", group: 3, phrase: "last 12 months" },
];

import { METRICS, DEFAULT_METRIC } from "./metrics.js";

export const DEFAULT_RANGE = "30d";

export const CUSTOM_RANGE = { id: "custom", label: "Custom range…", key: "U", group: 4 };
export const HOURLY_DAYS = 7;
export const MAX_CUSTOM_DAYS = 396;
const MONTH_FROM_DAYS = 92;

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isoOfDay(day) {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export function dayOfIso(text) {
  const m = ISO_RE.exec(String(text ?? ""));
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(0);
  date.setUTCFullYear(y, mo - 1, d);
  date.setUTCHours(0, 0, 0, 0);
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date.getTime() / DAY_MS;
}

const SPAN = { realtime: 1, today: 1, "7d": 7, "30d": 30, "12m": 365 };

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

export function rangeDays(rangeId, today, custom) {
  if (rangeId === "custom" && custom) return { from: custom.from, to: custom.to };
  if (rangeId === "yesterday") return { from: today - 1, to: today - 1 };
  if (rangeId === "mtd") return { from: monthStart(today), to: today };
  const span = SPAN[rangeId] ?? SPAN[DEFAULT_RANGE];
  return { from: today - (span - 1), to: today };
}

function monthStart(day) {
  const d = new Date(day * DAY_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / DAY_MS;
}

function nextMonthStart(day) {
  const d = new Date(day * DAY_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / DAY_MS;
}

export function seriesKind(rangeId, span) {
  if (rangeId === "custom") {
    if (!span) return "day";
    const { from, to, today } = span;
    if (from === to && from >= today - (HOURLY_DAYS - 1)) return "hour";
    return to - from + 1 <= MONTH_FROM_DAYS ? "day" : "month";
  }
  if (rangeId === "realtime") return "minute";
  if (rangeId === "today" || rangeId === "yesterday") return "hour";
  if (rangeId === "12m") return "month";
  return "day";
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
  const monthly = rangeId === "12m" || (rangeId === "custom" && to - from + 1 > MONTH_FROM_DAYS);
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

const pad2 = (n) => String(n).padStart(2, "0");
const HOUR_MS = 3600000;

export function hourBuckets(rows, day, nowMs = Date.now()) {
  const byHour = new Map();
  for (const r of Array.isArray(rows) ? rows : []) byHour.set(Number(r.hour), r);
  const nowHour = Math.floor(nowMs / HOUR_MS);
  const out = [];
  for (let i = 0; i < 24; i++) {
    const hour = day * 24 + i;
    const future = hour > nowHour;
    const b = { label: `${pad2(i)}:00`, start: day, hour, views: 0, sessions: 0, visitors: 0, bounces: 0, future };
    const r = future ? null : byHour.get(hour);
    if (r) add(b, r);
    out.push(b);
  }
  return out;
}

export function minuteBuckets(minutes) {
  return (Array.isArray(minutes) ? minutes : []).map((m) => {
    const minute = Number(m.minute);
    const mod = ((minute % 1440) + 1440) % 1440;
    return {
      label: `${pad2(Math.floor(mod / 60))}:${pad2(mod % 60)}`,
      minute,
      views: Number(m.views) || 0,
      visitors: Number(m.visitors) || 0,
      sessions: 0,
      bounces: 0,
      future: false,
    };
  });
}

export function parseParams(search) {
  const params = new URLSearchParams(String(search ?? ""));
  const canister = params.get("canister");
  const site = params.get("site");
  const range = params.get("range");
  const metric = params.get("metric");
  let from = null;
  let to = null;
  let rangeId = RANGES.some((r) => r.id === range) ? range : DEFAULT_RANGE;
  if (range === "custom") {
    const f = dayOfIso(params.get("from"));
    const t = dayOfIso(params.get("to"));
    if (f !== null && t !== null && f <= t) {
      rangeId = "custom";
      from = f;
      to = t;
    }
  }
  return {
    canister: canister !== null && CANISTER_RE.test(canister) ? canister : null,
    site: site !== null && SITE_RE.test(site) ? site : null,
    range: rangeId,
    metric: METRICS.some((m) => m.id === metric) ? metric : DEFAULT_METRIC,
    from,
    to,
    tz: params.get("tz") === "utc" ? "utc" : "local",
  };
}

export function toSearch({ canister, site, range, from, to, metric, tz } = {}) {
  const params = new URLSearchParams();
  if (canister != null) params.set("canister", canister);
  if (site != null) params.set("site", site);
  if (range != null) params.set("range", range);
  if (range === "custom" && from != null && to != null) {
    params.set("from", isoOfDay(from));
    params.set("to", isoOfDay(to));
  }
  if (metric != null) params.set("metric", metric);
  if (tz === "utc") params.set("tz", "utc");
  const s = params.toString();
  return s ? `?${s}` : "?";
}

export function formatNumber(n) {
  return numberFormat.format(n);
}
