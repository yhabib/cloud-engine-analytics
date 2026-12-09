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

/**
 * Bar heights in percent of the scale top. null for a null value.
 */
export function barHeights(values: readonly (number | null)[], top: number) {
  return values.map((v) => (v == null ? null : top > 0 ? Math.min(100, Math.max(0, (v / top) * 100)) : 0));
}

/**
 * The two grid lines: the top of the scale and the half.
 */
export function gridLines(top: number, metric?: string) {
  return [
    { at: 0, label: formatMetric(top, metric) },
    { at: 50, label: formatMetric(top / 2, metric) },
  ];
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
  const pad = (n: number) => String(n).padStart(2, "0");
  let when: string;
  if (b.hour != null && zone === "local") {
    when = `from ${hourLabel(b.hour, zone, site)} to ${hourLabel(b.hour + 1, zone, site)} on ${hourDay(b.hour, zone, site)} (${zoneName(zone, site)})`;
  } else if (b.hour != null) {
    const h = ((Number(b.hour) % 24) + 24) % 24;
    when = `from ${pad(h)}:00 to ${pad((h + 1) % 24)}:00 UTC`;
  } else if (b.minute != null) {
    when = `${b.label} UTC`;
  } else {
    const date = new Date(Number(b.start) * DAY_MS);
    when = kind === "month" ? longMonth.format(date) : longDate.format(date);
  }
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

export function plotCoordinates(
  values: readonly (number | null)[],
  top: number,
  { width, height }: { width: number; height: number },
) {
  const step = values.length ? width / values.length : 0;
  const barWidth = Math.max(0, step - Math.min(width > 900 ? 4 : 2, step / 2));
  const points = barHeights(values, top).map((percent, i) => {
    if (percent === null) return null;
    const h = (percent / 100) * height;
    const x = (i + 0.5) * step;
    const barHeight = h > 0 ? Math.min(height, Math.max(2, h)) : 0;
    return {
      x,
      y: height - h,
      bar: { x: x - barWidth / 2, y: height - barHeight, width: barWidth, height: barHeight },
    };
  });

  return { points, line: linePath(points) };
}

function linePath(points: readonly ({ x: number; y: number } | null)[]): string {
  const path: string[] = [];
  let connected = false;
  for (const point of points) {
    if (point) {
      const coordinates = `${point.x.toFixed(2)} ${point.y.toFixed(2)}`;
      // The zero-length segment lets an isolated point render with a round line cap.
      path.push(connected ? `L${coordinates}` : `M${coordinates} L${coordinates}`);
    }
    connected = point !== null;
  }
  return path.join(" ");
}
