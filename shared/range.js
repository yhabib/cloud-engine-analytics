// @ts-check
// Date ranges, time buckets and URL parameters for the dashboard.
// Pure module: no DOM; depends only on ./metrics.js. Day numbers are UTC days since the Unix epoch.

import { METRICS, DEFAULT_METRIC } from "./metrics.js";
import { CANISTER_ID_PATTERN } from "./canister-id-pattern.js";

/** @typedef {import("./metrics.js").Count} Count */
/** @typedef {Count & { day: number }} DayRow */
/** @typedef {Count & { hour: number }} HourRow */
/** @typedef {{ minute: number, views: number, visitors: number }} MinuteRow */
/**
 * @typedef {Count & {
 *   label: string,
 *   start?: number,
 *   hour?: number,
 *   minute?: number,
 *   future?: boolean,
 * }} Bucket
 */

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

export const DEFAULT_RANGE = "30d";

// The note view: the days around one date, opened by /sites/<site>?range=note&day=<utc-day>.
// Not part of RANGES, so no menu item and no shortcut.
export const NOTE_RANGE = "note";
export const NOTE_SPAN = 7;
const DAY_RE = /^(0|[1-9]\d{0,6})$/;

/**
 * The day of a note link, or null when it is missing or not a plain decimal of at most 7 digits.
 * @param {string | null | undefined} search
 * @returns {number | null}
 */
export function parseDay(search) {
  const value = new URLSearchParams(String(search ?? "")).get("day");
  return value !== null && DAY_RE.test(value) ? Number(value) : null;
}

/**
 * @param {number} day
 * @returns {{ from: number, to: number }}
 */
export function noteDays(day) {
  return { from: Math.max(0, day - NOTE_SPAN), to: day + NOTE_SPAN };
}

export const CUSTOM_RANGE = { id: "custom", label: "Custom range…", key: "U", group: 4 };
export const HOURLY_DAYS = 7;
export const MAX_CUSTOM_DAYS = 396;
const MONTH_FROM_DAYS = 92;

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** @param {number} day */
export function isoOfDay(day) {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/**
 * @param {string | null | undefined} text
 * @returns {number | null}
 */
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

/** @type {Record<string, number>} */
const SPAN = { realtime: 1, today: 1, "7d": 7, "30d": 30, "12m": 365 };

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

/**
 * @param {string} rangeId
 * @param {number} today
 * @param {{ from: number, to: number } | null} [custom]
 * @returns {{ from: number, to: number }}
 */
export function rangeDays(rangeId, today, custom) {
  if (rangeId === "custom" && custom) return { from: custom.from, to: custom.to };
  if (rangeId === "yesterday") return { from: today - 1, to: today - 1 };
  if (rangeId === "mtd") return { from: monthStart(today), to: today };
  const span = SPAN[rangeId] ?? SPAN[DEFAULT_RANGE];
  return { from: today - (span - 1), to: today };
}

/** @param {number} day */
function monthStart(day) {
  const d = new Date(day * DAY_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / DAY_MS;
}

/** @param {number} day */
function nextMonthStart(day) {
  const d = new Date(day * DAY_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / DAY_MS;
}

/**
 * @param {string} rangeId
 * @param {{ from: number, to: number, today: number } | null} [span]
 */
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

/**
 * @param {string} label
 * @param {number} start
 * @returns {Bucket}
 */
function empty(label, start) {
  return { label, start, views: 0, sessions: 0, visitors: 0, bounces: 0 };
}

/**
 * @param {Bucket} bucket
 * @param {Partial<Count>} row
 */
function add(bucket, row) {
  bucket.views += Number(row.views) || 0;
  bucket.sessions += Number(row.sessions) || 0;
  bucket.visitors += Number(row.visitors) || 0;
  bucket.bounces += Number(row.bounces) || 0;
}

// For 12m, `start` is the first day of the calendar month (even when the
// range begins mid-month); only days inside from..to are summed.
/**
 * @param {DayRow[] | null | undefined} days
 * @param {string} rangeId
 * @param {number} from
 * @param {number} to
 * @returns {Bucket[]}
 */
export function buckets(days, rangeId, from, to) {
  const rows = Array.isArray(days) ? days : [];
  /** @type {Bucket[]} */
  const out = [];
  if (!(to >= from)) return out;
  const inRange = rows.filter((r) => r.day >= from && r.day <= to);
  const monthly = rangeId === "12m" || (rangeId === "custom" && to - from + 1 > MONTH_FROM_DAYS);
  /** @type {Map<number, Bucket>} */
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
  for (const r of inRange) add(/** @type {Bucket} */ (index.get(monthly ? monthStart(r.day) : r.day)), r);
  return out;
}

/**
 * Daily buckets of the note view; days after today are future (no bar).
 * @param {DayRow[] | null | undefined} days
 * @param {number} day
 * @param {number} today
 * @returns {Bucket[]}
 */
export function noteBuckets(days, day, today) {
  const { from, to } = noteDays(day);
  return buckets(days, NOTE_RANGE, from, to).map((b) => ({ ...b, future: /** @type {number} */ (b.start) > today }));
}

/** @param {number} n */
const pad2 = (n) => String(n).padStart(2, "0");
const HOUR_MS = 3600000;

/**
 * @param {HourRow[] | null | undefined} rows
 * @param {number} day
 * @param {number} [nowMs]
 * @returns {Bucket[]}
 */
export function hourBuckets(rows, day, nowMs = Date.now()) {
  /** @type {Map<number, HourRow>} */
  const byHour = new Map();
  for (const r of Array.isArray(rows) ? rows : []) byHour.set(Number(r.hour), r);
  const nowHour = Math.floor(nowMs / HOUR_MS);
  /** @type {Bucket[]} */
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

/**
 * @param {MinuteRow[] | null | undefined} minutes
 * @returns {Bucket[]}
 */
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

/** @param {string | null | undefined} [search] */
export function parseParams(search) {
  const params = new URLSearchParams(String(search ?? ""));
  const canister = params.get("canister");
  const site = params.get("site");
  const range = params.get("range");
  const metric = params.get("metric");
  /** @type {number | null} */
  let from = null;
  /** @type {number | null} */
  let to = null;
  let rangeId = RANGES.some((r) => r.id === range) ? /** @type {string} */ (range) : DEFAULT_RANGE;
  const day = parseDay(search);
  if (range === NOTE_RANGE && day !== null) rangeId = NOTE_RANGE;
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
    canister: canister !== null && CANISTER_ID_PATTERN.test(canister) ? canister : null,
    site: site !== null && SITE_RE.test(site) ? site : null,
    range: rangeId,
    metric: METRICS.some((m) => m.id === metric) ? /** @type {string} */ (metric) : DEFAULT_METRIC,
    from,
    to,
    tz: params.get("tz") === "utc" ? "utc" : "local",
  };
}

/** @param {number} n */
export function formatNumber(n) {
  return numberFormat.format(n);
}
