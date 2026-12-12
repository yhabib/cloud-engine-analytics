// The previous period of the site page and the hour sums. Pure: no DOM, no network.
import { type Count, type HourRow, NOTE_RANGE, rangeDays, type Row, type ZoneOffset } from "./shared.ts";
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

const HOUR_MS = 3600000;
const monthStart = (day: number): number => rangeDays("mtd", day).from;

// The period the change sentence compares with, or null when there is no equal, fully stored one.
export function previousPeriod({
  rangeId,
  from,
  to,
  today,
  nowMs,
  oldestDay,
  offsets = UTC_SITE_ZONE.offsets,
}: {
  rangeId: string;
  from: number;
  to: number;
  today: number;
  nowMs: number;
  oldestDay: number;
  offsets?: readonly ZoneOffset[];
}): PreviousPeriod | null {
  if (rangeId === "realtime" || rangeId === NOTE_RANGE) return null;
  if (from === today && to === today && (rangeId === "today" || rangeId === "custom")) {
    const { fromHour } = dayHours(offsets, today);
    const k = Math.floor(nowMs / HOUR_MS) - fromHour;
    if (k <= 0) return null;
    const prevDay = today - 1;
    const prev = dayHours(offsets, prevDay);
    return {
      kind: "hours",
      fromHour,
      toHour: fromHour + k - 1,
      prevDay,
      prevFromHour: prev.fromHour,
      prevToHour: Math.min(prev.fromHour + k - 1, prev.toHour),
    };
  }
  let prevFrom: number;
  let prevTo: number;
  if (rangeId === "mtd") {
    if (monthStart(from) !== from) return null;
    const n = to - from + 1;
    prevFrom = monthStart(from - 1);
    prevTo = prevFrom + n - 1;
    if (prevTo >= from) return null;
  } else {
    const span = to - from + 1;
    prevFrom = from - span;
    prevTo = from - 1;
  }
  if (prevFrom < oldestDay) return null;
  return { kind: "days", from: prevFrom, to: prevTo };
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
