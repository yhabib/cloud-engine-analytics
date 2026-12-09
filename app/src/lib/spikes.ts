// Spike detection for the dashboard chart: marks a day bar that is well above the median
// of the same weekday of the site in the stored days, and finds the top source and page of one day.
// Pure module: no DOM. Day numbers are days of the site (see isoOfDay) counted from the Unix epoch.
import type { DayRow, Row } from "./shared.ts";

export const SPIKE_FACTOR = 2;
export const SPIKE_MIN_GAIN = 5;
export const SPIKE_MIN_SAMPLES = 3;
export const SPIKE_METRICS = ["visitors", "views", "sessions"] as const;

export type SpikeMetric = (typeof SPIKE_METRICS)[number];
export type Spike = { value: number; median: number };
export type DayTop = { source: string | null; page: string | null };

function isSpikeMetric(metric: string): metric is SpikeMetric {
  return (SPIKE_METRICS as readonly string[]).includes(metric);
}

// Weekday of a site day number: 0 = Sunday ... 6 = Saturday.
export function weekdayOf(day: number): number {
  return (((day + 4) % 7) + 7) % 7;
}

export function median(values: readonly number[]): number | null {
  if (!Array.isArray(values) || values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function findSpikes(
  baseline: readonly DayRow[] | null | undefined,
  days: readonly number[] | null | undefined,
  metric: string,
): Map<number, Spike> {
  const out = new Map<number, Spike>();
  if (!isSpikeMetric(metric)) return out;
  const rows = Array.isArray(baseline) ? baseline : [];
  const list = Array.isArray(days) ? days : [];
  const byDay = new Map<number, DayRow>();
  for (const r of rows) if (r && !byDay.has(r.day)) byDay.set(r.day, r);
  for (const d of list) {
    const row = byDay.get(d);
    if (!row) continue;
    const value = Number(row[metric]) || 0;
    const wd = weekdayOf(d);
    const samples: number[] = [];
    for (const r of rows) {
      if (r && r.day !== d && weekdayOf(r.day) === wd) samples.push(Number(r[metric]) || 0);
    }
    if (samples.length < SPIKE_MIN_SAMPLES) continue;
    const m = median(samples);
    if (m !== null && value >= SPIKE_FACTOR * m && value - m >= SPIKE_MIN_GAIN) out.set(d, { value, median: m });
  }
  return out;
}

function topKey(rows: readonly Row[] | null | undefined): string | null {
  if (!Array.isArray(rows)) return null;
  let best: Row | null = null;
  for (const r of rows) {
    if (r && (best === null || Number(r.visitors) > Number(best.visitors))) best = r;
  }
  return best ? best.key : null;
}

export function topOfDay(stats: { referrers?: readonly Row[]; paths?: readonly Row[] } | null | undefined): DayTop {
  const s = stats ?? {};
  const src = topKey(s.referrers);
  return {
    source: src === null ? null : src === "" || src === "(none)" ? "Direct" : src,
    page: topKey(s.paths),
  };
}
