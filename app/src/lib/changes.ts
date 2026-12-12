// The "what changed" sentence of the site page. Pure: no DOM, no network.
import { countryPlaces } from "./countries.ts";
import { type Count, formatNumber, type HourRow, NOTE_RANGE, rangeDays, type Row, type ZoneOffset } from "./shared.ts";
import { dayHours, UTC_SITE_ZONE } from "./site-zone.ts";

export type ChangeMetric = "visitors" | "views" | "sessions";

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

export type ChangeContributor = {
  label: string;
  delta: number;
  amount: string;
};

export type ChangeSummary = {
  metric: ChangeMetric;
  name: string;
  pct: number;
  direction: "up" | "down" | "same";
  lead: string;
  contributors: ChangeContributor[];
};

const NAMES: Record<ChangeMetric, string> = {
  visitors: "Visitors",
  views: "Page views",
  sessions: "Sessions",
};
const DEVICES: Record<string, string> = {
  desktop: "Desktop",
  mobile: "Mobile",
  tablet: "Tablet",
  unknown: "Unknown",
};
const MINUS = "−";

const val = (row: Partial<Count> | null | undefined, m: ChangeMetric): number => Number(row?.[m]) || 0;

type Dimension<R extends Row = Row> = {
  rows: (s: ChangeStats, source: "ip" | "timeZone") => readonly R[] | null | undefined;
  skip?: (r: R) => boolean;
  label: (r: R) => string;
};

const DIMENSIONS: readonly Dimension<Row & { name?: string }>[] = [
  { rows: (s) => s.referrers, label: (r) => (r.key === "" || r.key === "(none)" ? "Direct" : r.key) },
  { rows: (s) => s.paths, label: (r) => r.key },
  { rows: (s) => s.utmSources, skip: (r) => r.key === "(none)", label: (r) => r.key },
  { rows: (s, source) => countryPlaces(s, source).places, label: (r) => r.name ?? r.key },
  { rows: (s) => s.devices, label: (r) => (Object.hasOwn(DEVICES, r.key) ? DEVICES[r.key] : r.key) },
  { rows: (s) => s.browsers, label: (r) => r.key },
  { rows: (s) => s.oses, label: (r) => r.key },
];

function best(
  dim: Dimension<Row & { name?: string }>,
  stats: ChangeStats,
  previous: ChangeStats,
  m: ChangeMetric,
  sign: number,
): { delta: number; label: string } | null {
  const { source } = countryPlaces(stats);
  const cur = (dim.rows(stats, source) || []).filter((r) => !dim.skip?.(r));
  const prev = (dim.rows(previous, source) || []).filter((r) => !dim.skip?.(r));
  const keys = new Map<
    string,
    { cur?: Row & { name?: string }; prev?: Row & { name?: string }; row: Row & { name?: string } }
  >();
  for (const r of cur) if (!keys.has(r.key)) keys.set(r.key, { cur: r, row: r });
  for (const r of prev) {
    const e = keys.get(r.key);
    if (e) e.prev = r;
    else keys.set(r.key, { prev: r, row: r });
  }
  let top: { delta: number; label: string } | null = null;
  for (const e of keys.values()) {
    const delta = val(e.cur, m) - val(e.prev, m);
    if (Math.sign(delta) !== sign || Math.abs(delta) < 1) continue;
    if (!top || Math.abs(delta) > Math.abs(top.delta)) top = { delta, label: dim.label(e.row) };
  }
  return top;
}

export function describeChange({
  stats,
  previous,
  metric,
  rangeId,
}: {
  stats?: ChangeStats | null;
  previous?: ChangeStats | null;
  metric?: string;
  rangeId?: string;
} = {}): ChangeSummary | null {
  if (rangeId === "realtime" || !stats || !previous) return null;
  const m: ChangeMetric = metric === "views" || metric === "sessions" ? metric : "visitors";
  const base = val(previous.total, m);
  if (!base) return null;
  const cur = val(stats.total, m);
  const pct = Math.round((100 * (cur - base)) / base);
  const name = NAMES[m];
  if (pct === 0) {
    return {
      metric: m,
      name,
      pct: 0,
      direction: "same",
      lead: `${name} are about the same as in the previous period.`,
      contributors: [],
    };
  }
  const direction = pct > 0 ? "up" : "down";
  const lead = `${name} are ${direction} ${formatNumber(Math.abs(pct))}%.`;

  const sign = Math.sign(cur - base);
  const found: Array<{ delta: number; label: string; i: number }> = [];
  DIMENSIONS.forEach((dim, i) => {
    const b = best(dim, stats, previous, m, sign);
    if (b) found.push({ ...b, i });
  });
  found.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.i - b.i);
  const plural = name.toLowerCase();
  const contributors: ChangeContributor[] = found.slice(0, 2).map((f) => {
    const n = Math.abs(f.delta);
    const amount = `${f.delta > 0 ? "+" : MINUS}${formatNumber(n)} ${n === 1 ? plural.slice(0, -1) : plural}`;
    return { label: f.label, delta: f.delta, amount };
  });

  return { metric: m, name, pct, direction, lead, contributors };
}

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
