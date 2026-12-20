// Scales, coordinates, and labels for the site chart.
import { type Bucket, formatMetric, metricValue, type SiteTimeZone, seriesKind, unitOf } from "./shared.ts";
import { UTC_SITE_ZONE } from "./site-zone.ts";
import { hourDay, hourLabel, type Zone, zoneName } from "./zone.ts";

type AxisOptions = { kind?: string; zone?: Zone; site?: SiteTimeZone };

const DAY_MS = 86400000;
const shortWeekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });
const shortMonth = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });

/**
 * Top of the scale: the first of 1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8 times a power of ten
 * at or above max. With whole (a count) the half must be a whole number too.
 */
export function niceMax(max: number, whole: boolean) {
  const m = Number(max);
  const x = m > 0 ? m : 1;
  const p = 10 ** Math.floor(Math.log10(x));
  for (const q of [p, 10 * p]) {
    for (const s of [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8]) {
      const v = Number((s * q).toPrecision(3));
      if (v >= x && (!whole || Number.isInteger(v / 2))) return v;
    }
  }
  return 20 * p;
}

/**
 * The value of each bucket for a metric.
 */
export function seriesValues(series: readonly Bucket[], metric?: string) {
  return series.map((b) => (b.future ? null : metricValue(b, metric)));
}

type BrushRange = { from: number; to: number; first: number; last: number; days: number; visitors: number };

export function brushRange(startIndex: number, endIndex: number, series: readonly Bucket[]): BrushRange | null {
  const first = Math.max(0, Math.min(startIndex, endIndex));
  let last = Math.min(series.length - 1, Math.max(startIndex, endIndex));
  while (last > first && series[last].future) last--;
  if (last <= first) return null;
  const from = series[first].start;
  const to = series[last].start;
  if (from === undefined || to === undefined) return null;

  let visitors = 0;
  for (let i = first; i <= last; i++) {
    const bucket = series[i];
    if (bucket.start === undefined || bucket.future) return null;
    visitors += bucket.visitors;
  }
  return { from, to, first, last, days: last - first + 1, visitors };
}

export function brushText({ from, to, days, visitors }: BrushRange) {
  return {
    dates: `${shortDate.format(from * DAY_MS)} to ${shortDate.format(to * DAY_MS)}`,
    value: formatMetric(visitors),
    unit: `visitors in ${days} days`,
  };
}

/**
 * Bar heights in percent of the scale top. null for a null value.
 */
export function barHeights(values: readonly (number | null)[], top: number) {
  return values.map((v) => (v == null ? null : top > 0 ? Math.min(100, Math.max(0, (v / top) * 100)) : 0));
}

/**
 * The grid lines above the zero line: the top of the scale, the half, and a quarter line on each side of the half.
 * Only the top and the half have a label: a nice scale top has a round half, and not always a round quarter.
 */
export function gridLines(top: number, metric?: string) {
  return [
    { at: 0, label: formatMetric(top, metric) },
    { at: 25, label: "" },
    { at: 50, label: formatMetric(top / 2, metric) },
    { at: 75, label: "" },
  ];
}

/**
 * The index of the first slot with stored data, for a day series: the slots before it get the "no data" block.
 * 0 when the first stored day is unknown, before the series, or after its last day.
 */
export function firstDataIndex(series: readonly Bucket[], firstDay: number | null): number {
  if (firstDay === null) return 0;
  const index = series.findIndex((b) => b.start === firstDay);
  return index > 0 ? index : 0;
}

/** "No data before Dec 3" */
export function noDataLabel(firstDay: number): string {
  return `No data before ${shortDate.format(firstDay * DAY_MS)}`;
}

/**
 * One label per bar: {text, end}. The last one is "Today" or "This month".
 */
export function axisLabels(
  series: readonly Bucket[],
  rangeId: string,
  { kind, zone, site = UTC_SITE_ZONE }: AxisOptions = {},
) {
  const n = series.length;
  const k = kind ?? seriesKind(rangeId);
  if (k === "hour") {
    return series.map((b, i) => ({
      text: i % 6 === 0 ? hourLabel(b.hour ?? 0, zone ?? "utc", site) : "",
      end: false,
    }));
  }
  if (k === "minute") {
    return series.map((_, i) =>
      i === n - 1 ? { text: "Now", end: true } : { text: i <= 20 && i % 10 === 0 ? `-${30 - i} min` : "", end: false },
    );
  }
  if (rangeId === "custom") {
    const step = k === "month" ? 1 : n <= 7 ? 1 : 7;
    const fmt = k === "month" ? shortMonth : shortDate;
    return series.map((b, i) => ({
      text: i % step === 0 ? fmt.format(new Date(Number(b.start) * DAY_MS)) : "",
      end: false,
    }));
  }
  if (rangeId === "note") {
    return series.map((b, i) => ({
      text: i % 7 === 0 ? shortDate.format(new Date(Number(b.start) * DAY_MS)) : "",
      end: false,
    }));
  }
  const monthly = k === "month";
  return series.map((b, i) => {
    const date = new Date(Number(b.start) * DAY_MS);
    if (i === n - 1) return { text: monthly ? "This month" : "Today", end: true };
    if (monthly) return { text: shortMonth.format(date), end: false };
    if (rangeId === "7d") return { text: shortWeekday.format(date), end: false };
    return { text: i % 7 === 0 && i < n - 3 ? shortDate.format(date) : "", end: false };
  });
}

export function chartLabel(
  metricUnit: string,
  rangeId: string,
  kind = seriesKind(rangeId),
  zone: Zone = "utc",
  site: SiteTimeZone = UTC_SITE_ZONE,
) {
  const unit = kind === "month" ? "month" : kind === "hour" ? "hour" : kind === "minute" ? "minute" : "day";
  return `${metricUnit} for each ${unit}${kind === "hour" ? ` (${zoneName(zone, site)})` : ""}. Use the arrow keys to read ${unit === "hour" ? "an" : "a"} ${unit}.`;
}

/**
 * The words that name one bucket: "Monday, Dec 1" for a day, "November" for a month,
 * "from 14:00 to 15:00 UTC" for an hour, "14:05 UTC" for a minute. short drops the weekday of a day.
 */
export function bucketWhen(
  b: Partial<Bucket>,
  kind: string,
  zone: Zone = "utc",
  site: SiteTimeZone = UTC_SITE_ZONE,
  short = false,
): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  if (b.hour != null && zone === "local") {
    return `from ${hourLabel(b.hour, zone, site)} to ${hourLabel(b.hour + 1, zone, site)} on ${hourDay(b.hour, zone, site)} (${zoneName(zone, site)})`;
  }
  if (b.hour != null) {
    const h = ((Number(b.hour) % 24) + 24) % 24;
    return `from ${pad(h)}:00 to ${pad((h + 1) % 24)}:00 UTC`;
  }
  if (b.minute != null) return `${b.label} UTC`;
  const date = new Date(Number(b.start) * DAY_MS);
  if (kind === "month") return longMonth.format(date);
  return (short ? shortDate : longDate).format(date);
}

/**
 * A plain-text sentence for one bucket, for a screen reader: "Monday, Dec 1: 42 visitors."
 */
export function barText(
  b: Partial<Bucket>,
  metric: string,
  rangeId: string,
  kind = seriesKind(rangeId),
  zone: Zone = "utc",
  site: SiteTimeZone = UTC_SITE_ZONE,
) {
  const when = bucketWhen(b, kind, zone, site);
  const v = b.future ? null : metricValue(b, metric);
  const value = v == null ? "no data" : `${formatMetric(v, metric)} ${unitOf(v, metric)}`;
  return `${when}: ${value}.`;
}

const DURATION_STEPS = [10, 20, 30, 60, 120, 180, 240, 300, 360, 480, 600, 900, 1200, 1800, 2400, 3600];

export function scaleTop(values: readonly (number | null)[], metric: string): number {
  const max = Math.max(0, ...values.map((v) => v ?? 0));
  if (metric === "bounce-rate") return Math.min(1, niceMax(max, false));
  if (metric === "visit-duration") {
    for (const step of DURATION_STEPS) {
      if (step >= max) return step;
    }
    return niceMax(max / 3600, true) * 3600;
  }
  return niceMax(max, metric !== "views-per-session");
}

export function bucketKey(bucket: Bucket): number | undefined {
  return bucket.minute ?? bucket.hour ?? bucket.start;
}

export function noteLabel(day: number, text: string): string {
  return `Note on ${shortDate.format(new Date(day * DAY_MS))}: ${text}`;
}

export type Bar = { x: number; y: number; width: number; height: number };

const MAX_BAR = 40;
const MIN_BAR = 3;
const BAR_SHARE = 0.62;
const MAX_PAIRED_BAR = 20;
const PAIRED_SHARE = 0.38;
const PAIR_GAP = 2;
// Under this slot width two bars of 3 px and their gap do not fit side by side.
const OVERLAY_SLOT = 9;

/**
 * Which bucket is still filling: today for days, the current month for months, the current
 * hour for hours. -1 for minutes, and for a closed range that does not reach now.
 */
export function partialIndex(series: readonly Bucket[], kind: string, today: number, nowMs: number): number {
  if (kind === "day") return series.findIndex((b) => b.start === today);
  if (kind === "month") {
    const now = new Date(today * DAY_MS);
    return series.findIndex((b) => {
      const date = new Date(Number(b.start) * DAY_MS);
      return date.getUTCFullYear() === now.getUTCFullYear() && date.getUTCMonth() === now.getUTCMonth();
    });
  }
  if (kind === "hour") {
    const hour = Math.floor(nowMs / 3600000);
    return series.findIndex((b) => b.hour === hour);
  }
  return -1;
}

/**
 * Bar rectangles for the values and, in the same slots, for the previous period.
 * A bar is 62% of its slot, from 3 px to 40 px. Two bars in a slot are 38% of the slot each, 20 px at most,
 * 2 px apart (previous left, current right).
 * A slot under 9 px with a comparison puts a thinner current bar over the previous one.
 */
export function plotCoordinates(
  values: readonly (number | null)[],
  top: number,
  { width, height }: { width: number; height: number },
  previousValues: readonly (number | null)[] = [],
) {
  const slot = values.length ? width / values.length : 0;
  const compared = previousValues.length > 0;
  const overlay = compared && slot < OVERLAY_SLOT;
  const paired = compared && !overlay;
  const wide = Math.min(slot, MAX_BAR, Math.max(MIN_BAR, slot * BAR_SHARE));
  const half = Math.min(MAX_PAIRED_BAR, Math.max(MIN_BAR, slot * PAIRED_SHARE));
  const thin = Math.min(wide, Math.max(2, Math.round(wide * 0.45)));
  const barOf = (percent: number | null, x: number, w: number): Bar | null => {
    if (percent === null) return null;
    const h = (percent / 100) * height;
    const barHeight = h > 0 ? Math.min(height, Math.max(2, h)) : 0;
    return { x, y: height - barHeight, width: w, height: barHeight };
  };
  const points = barHeights(values, top).map((percent, i) => {
    if (percent === null) return null;
    const center = (i + 0.5) * slot;
    const w = paired ? half : overlay ? thin : wide;
    const x = paired ? center + PAIR_GAP / 2 : center - w / 2;
    return { x: center, y: height - (percent / 100) * height, bar: barOf(percent, x, w) as Bar };
  });
  const previousBars = compared
    ? barHeights(
        values.map((_, i) => previousValues[i] ?? null),
        top,
      ).map((percent, i) => {
        const center = (i + 0.5) * slot;
        return paired ? barOf(percent, center - PAIR_GAP / 2 - half, half) : barOf(percent, center - wide / 2, wide);
      })
    : [];
  return { points, previousBars, slot, paired };
}

/**
 * A bar as a path: round at the data end (top), square at the base.
 */
export function barPath({ x, y, width, height }: Bar, radius: number): string {
  const r = Math.max(0, Math.min(radius, width / 2, height));
  const f = (n: number) => Number(n.toFixed(2));
  return `M${f(x)} ${f(y + height)}V${f(y + r)}a${r} ${r} 0 0 1 ${r} ${-r}h${f(width - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}V${f(y + height)}Z`;
}
