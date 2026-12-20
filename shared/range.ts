// Date ranges, time buckets and URL parameters for the dashboard.
// Pure module: no DOM; depends only on ./metrics.ts. Day numbers are UTC days since the Unix epoch.

import type { Count, DayRow, DurationRow, HourRow, MinuteRow } from "./api-types.ts";
import { CANISTER_ID_PATTERN } from "./canister-id-pattern.ts";
import { DEFAULT_METRIC, METRICS } from "./metrics.ts";

export type Bucket = Count & {
  label: string;
  start?: number;
  hour?: number;
  minute?: number;
  future?: boolean;
  seconds?: number;
  durationSessions?: number;
};

const DAY_MS = 86400000;

// `label` is the full name (page title, legend). `short` is the text of the period control.
export const RANGES = [
  { id: "realtime", label: "Realtime", short: "Realtime", key: "R", group: 1, phrase: "right now" },
  { id: "today", label: "Today", short: "Today", key: "D", group: 1, phrase: "today" },
  { id: "yesterday", label: "Yesterday", short: "Yesterday", key: "E", group: 1, phrase: "yesterday" },
  { id: "7d", label: "Last 7 days", short: "7 days", key: "W", group: 2, phrase: "last 7 days" },
  { id: "30d", label: "Last 30 days", short: "30 days", key: "T", group: 2, phrase: "last 30 days" },
  { id: "mtd", label: "Month to date", short: "This month", key: "M", group: 3, phrase: "this month" },
  { id: "12m", label: "Last 12 months", short: "12 months", key: "L", group: 3, phrase: "last 12 months" },
];

export const DEFAULT_RANGE = "30d";

// The note view: the days around one date, opened by /site/?id=<site>&range=note&day=<utc-day>
// (other query parameters such as canister and metric are kept).
// Not part of RANGES, so no menu item and no shortcut.
export const NOTE_RANGE = "note";
export const NOTE_SPAN = 7;
const DAY_RE = /^(0|[1-9]\d{0,6})$/;

/** The day of a note link, or null when it is missing or not a plain decimal of at most 7 digits. */
export function parseDay(search: string | null | undefined): number | null {
  const value = new URLSearchParams(String(search ?? "")).get("day");
  return value !== null && DAY_RE.test(value) ? Number(value) : null;
}

export function noteDays(day: number): { from: number; to: number } {
  return { from: Math.max(0, day - NOTE_SPAN), to: day + NOTE_SPAN };
}

export const CUSTOM_RANGE = { id: "custom", label: "Custom range…", key: "U", group: 4 };
export const HOURLY_DAYS = 7;
export const MAX_CUSTOM_DAYS = 396;
const MONTH_FROM_DAYS = 92;

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isoOfDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export function dayOfIso(text: string | null | undefined): number | null {
  const m = ISO_RE.exec(String(text ?? ""));
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(0);
  date.setUTCFullYear(y, mo - 1, d);
  date.setUTCHours(0, 0, 0, 0);
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date.getTime() / DAY_MS;
}

const SPAN: Record<string, number> = { realtime: 1, today: 1, "7d": 7, "30d": 30, "12m": 365 };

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

export function todayDay(nowMs = Date.now()): number {
  return Math.floor(nowMs / DAY_MS);
}

export function rangeDays(
  rangeId: string,
  today: number,
  custom?: { from: number; to: number } | null,
): { from: number; to: number } {
  if (rangeId === "custom" && custom) return { from: custom.from, to: custom.to };
  if (rangeId === "yesterday") return { from: today - 1, to: today - 1 };
  if (rangeId === "mtd") return { from: monthStart(today), to: today };
  const span = SPAN[rangeId] ?? SPAN[DEFAULT_RANGE];
  return { from: today - (span - 1), to: today };
}

function monthStart(day: number): number {
  const d = new Date(day * DAY_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / DAY_MS;
}

function nextMonthStart(day: number): number {
  const d = new Date(day * DAY_MS);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) / DAY_MS;
}

export function seriesKind(rangeId: string, span?: { from: number; to: number; today: number } | null): string {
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

function empty(label: string, start: number): Bucket {
  return { label, start, views: 0, sessions: 0, visitors: 0, bounces: 0 };
}

function add(bucket: Bucket, row: Partial<Count>): void {
  bucket.views += Number(row.views) || 0;
  bucket.sessions += Number(row.sessions) || 0;
  bucket.visitors += Number(row.visitors) || 0;
  bucket.bounces += Number(row.bounces) || 0;
}

// For 12m, `start` is the first day of the calendar month (even when the
// range begins mid-month); only days inside from..to are summed.
export function buckets(
  days: DayRow[] | null | undefined,
  rangeId: string,
  from: number,
  to: number,
  durations?: readonly DurationRow[] | null,
): Bucket[] {
  const rows = Array.isArray(days) ? days : [];
  const out: Bucket[] = [];
  if (!(to >= from)) return out;
  const inRange = rows.filter((r) => r.day >= from && r.day <= to);
  const durationByDay = new Map<number, number>();
  for (const d of Array.isArray(durations) ? durations : []) {
    if (d.day >= from && d.day <= to) durationByDay.set(d.day, Number(d.seconds) || 0);
  }
  const monthly = rangeId === "12m" || (rangeId === "custom" && to - from + 1 > MONTH_FROM_DAYS);
  const index = new Map<number, Bucket>();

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
  for (const r of inRange) {
    const b = index.get(monthly ? monthStart(r.day) : r.day) as Bucket;
    add(b, r);
    const sec = durationByDay.get(r.day);
    if (sec !== undefined) {
      b.seconds = (b.seconds ?? 0) + sec;
      b.durationSessions = (b.durationSessions ?? 0) + (Number(r.sessions) || 0);
    }
  }
  return out;
}

/** Daily buckets of the note view; days after today are future (no bar). */
export function noteBuckets(
  days: DayRow[] | null | undefined,
  day: number,
  today: number,
  durations?: readonly DurationRow[] | null,
): Bucket[] {
  const { from, to } = noteDays(day);
  return buckets(days, NOTE_RANGE, from, to, durations).map((b) => ({ ...b, future: (b.start as number) > today }));
}

const pad2 = (n: number): string => String(n).padStart(2, "0");
const HOUR_MS = 3600000;

export function hourBuckets(
  rows: HourRow[] | null | undefined,
  day: number,
  fromHour: number,
  toHour: number,
  nowMs?: number,
): Bucket[];
export function hourBuckets(rows: HourRow[] | null | undefined, day: number, nowMs?: number): Bucket[];
export function hourBuckets(
  rows: HourRow[] | null | undefined,
  day: number,
  fromHourOrNowMs?: number,
  toHour?: number,
  nowMs?: number,
): Bucket[] {
  const from = toHour === undefined ? day * 24 : (fromHourOrNowMs as number);
  const to = toHour ?? from + 23;
  const nowHour = Math.floor(
    (toHour === undefined ? (fromHourOrNowMs ?? Date.now()) : (nowMs ?? Date.now())) / HOUR_MS,
  );
  const byHour = new Map<number, HourRow>();
  for (const r of Array.isArray(rows) ? rows : []) byHour.set(Number(r.hour), r);
  const out: Bucket[] = [];
  for (let hour = from; hour <= to; hour++) {
    const future = hour > nowHour;
    const b: Bucket = { ...empty(`${pad2(((hour % 24) + 24) % 24)}:00`, day), hour, future };
    const r = future ? null : byHour.get(hour);
    if (r) add(b, r);
    out.push(b);
  }
  return out;
}

export function minuteBuckets(minutes: MinuteRow[] | null | undefined): Bucket[] {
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

export type Params = {
  canister: string | null;
  site: string | null;
  range: string;
  metric: string;
  from: number | null;
  to: number | null;
  tz: "utc" | "local";
};

export function parseParams(search?: string | null): Params {
  const params = new URLSearchParams(String(search ?? ""));
  const canister = params.get("canister");
  const site = params.get("site");
  const range = params.get("range");
  const metric = params.get("metric");
  let from: number | null = null;
  let to: number | null = null;
  let rangeId = RANGES.some((r) => r.id === range) ? (range as string) : DEFAULT_RANGE;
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
    metric: METRICS.some((m) => m.id === metric) ? (metric as string) : DEFAULT_METRIC,
    from,
    to,
    tz: params.get("tz") === "utc" ? "utc" : "local",
  };
}

export function formatNumber(n: number): string {
  return numberFormat.format(n);
}
