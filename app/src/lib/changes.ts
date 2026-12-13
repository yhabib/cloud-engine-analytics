// The previous period of the site page and the hour sums. Pure: no DOM, no network.
import { type Count, type HourRow, NOTE_RANGE, rangeDays, type Row, seriesKind, type ZoneOffset } from "./shared.ts";
import { dayHours, UTC_SITE_ZONE } from "./site-zone.ts";

export type ChangeStats = {
  total?: Partial<Count> | null;
  paths?: readonly Row[] | null;
  referrers?: readonly Row[] | null;
  utmSources?: readonly Row[] | null;
  devices?: readonly Row[] | null;
  browsers?: readonly Row[] | null;
  oses?: readonly Row[] | null;
  timeZones?: readonly Row[] | null;
  countries?: readonly Row[] | null;
};

export type PreviousPeriod =
  | { kind: "days"; from: number; to: number }
  | {
      kind: "hours";
      fromHour: number;
      toHour: number;
      prevDay: number;
      prevFromHour: number;
      prevToHour: number;
    };

export type Compare = { mode: "off" } | { mode: "previous" } | { mode: "year" };
export const DEFAULT_COMPARE: Compare = { mode: "previous" };
export type ComparedPeriod = PreviousPeriod & { label: string; dates: string };

export function readCompare(search: string): Compare {
  const mode = new URLSearchParams(search).get("compare");
  return mode === "off" || mode === "year" ? { mode } : DEFAULT_COMPARE;
}

export function compareParam(compare: Compare): string | null {
  return compare.mode === "previous" ? null : compare.mode;
}

const PREVIOUS_LABEL: Record<string, string> = {
  today: "the same hours yesterday",
  yesterday: "the day before",
  "7d": "the 7 days before",
  "30d": "the 30 days before",
  "12m": "the 12 months before",
  mtd: "the same days last month",
};
const DAY_MS = 86400000;
const dateOptions = { timeZone: "UTC", month: "short", day: "numeric" } as const;
const shortDay = new Intl.DateTimeFormat("en-US", dateOptions);
const weekday = new Intl.DateTimeFormat("en-US", { ...dateOptions, weekday: "short" });

function comparedDates(from: number, to: number, today: number): string {
  const year = new Date(today * DAY_MS).getUTCFullYear();
  const format = (day: number) => {
    const date = new Date(day * DAY_MS);
    const dateYear = date.getUTCFullYear();
    return (from === to ? weekday : shortDay).format(date) + (dateYear === year ? "" : `, ${dateYear}`);
  };
  return from === to ? format(from) : `${format(from)} – ${format(to)}`;
}

const HOUR_MS = 3600000;
const monthStart = (day: number): number => rangeDays("mtd", day).from;

// The comparison range, or null when it is disabled or outside retention.
export function previousPeriod({
  rangeId,
  from,
  to,
  today,
  nowMs,
  oldestDay,
  offsets = UTC_SITE_ZONE.offsets,
  compare = DEFAULT_COMPARE,
}: {
  rangeId: string;
  from: number;
  to: number;
  today: number;
  nowMs: number;
  oldestDay: number;
  offsets?: readonly ZoneOffset[];
  compare?: Compare;
}): ComparedPeriod | null {
  if (compare.mode === "off" || rangeId === "realtime" || rangeId === NOTE_RANGE) return null;
  const year = compare.mode === "year";
  const elapsed = from === today && to === today && (rangeId === "today" || rangeId === "custom");
  if (elapsed || (year && seriesKind(rangeId, { from, to, today }) === "hour")) {
    const { fromHour, toHour } = dayHours(offsets, from);
    const end = elapsed ? Math.floor(nowMs / HOUR_MS) - 1 : toHour;
    const prevDay = from - (year ? 364 : 1);
    if (end < fromHour || prevDay < oldestDay) return null;
    const prev = dayHours(offsets, prevDay);
    return {
      kind: "hours",
      fromHour,
      toHour: end,
      prevDay,
      prevFromHour: prev.fromHour,
      prevToHour: elapsed ? Math.min(prev.fromHour + end - fromHour, prev.toHour) : prev.toHour,
      label: year ? "the same weekday last year" : "the same hours yesterday",
      dates: comparedDates(prevDay, prevDay, today),
    };
  }
  let prevFrom: number;
  let prevTo: number;
  const span = to - from + 1;
  if (year) {
    prevFrom = from - 364;
    prevTo = to - 364;
  } else if (rangeId === "mtd") {
    if (monthStart(from) !== from) return null;
    prevFrom = monthStart(from - 1);
    prevTo = prevFrom + span - 1;
    if (prevTo >= from) return null;
  } else {
    prevFrom = from - span;
    prevTo = from - 1;
  }
  if (prevFrom < oldestDay) return null;
  const label = year
    ? "the same days last year"
    : (PREVIOUS_LABEL[rangeId] ?? (span === 1 ? "the day before" : `the ${span.toLocaleString("en-US")} days before`));
  return { kind: "days", from: prevFrom, to: prevTo, label, dates: comparedDates(prevFrom, prevTo, today) };
}

const FIELDS = ["views", "sessions", "visitors", "bounces"] as const;

// Sum of the hour rows inside fromHour..toHour. A missing hour counts as zero.
export function hourTotals(rows: readonly HourRow[], fromHour: number, toHour: number): ChangeStats {
  const total: Partial<Count> = {};
  for (const f of FIELDS) {
    if (rows.some((r) => Number.isFinite(r[f]))) total[f] = 0;
  }
  for (const r of rows) {
    if (!(r.hour >= fromHour && r.hour <= toHour)) continue;
    for (const f of FIELDS) {
      if (Number.isFinite(r[f])) total[f] = (total[f] ?? 0) + r[f];
    }
  }
  return { total };
}
