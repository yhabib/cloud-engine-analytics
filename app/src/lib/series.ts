// The series that the chart and the sentence of the site page draw from a state. Pure: no DOM.
import {
  type Bucket,
  buckets,
  DEFAULT_METRIC,
  hourBuckets,
  minuteBuckets,
  NOTE_RANGE,
  noteBuckets,
  seriesKind,
} from "./shared.ts";
import type { SiteState } from "../site/types.ts";
import { dayHours, UTC_SITE_ZONE } from "./site-zone.ts";

type Shown = Pick<SiteState, "range" | "from" | "to" | "day" | "metric" | "stats" | "hours" | "realtime"> & {
  siteZone?: SiteState["siteZone"];
};

// The series kind of a state: custom ranges depend on their days. null without a report.
export function kindOf(state: Shown, today: number): string | null {
  if (!state.stats || state.from === null || state.to === null) return null;
  return seriesKind(state.range, { from: state.from, to: state.to, today });
}

// The days of the note view, for the range chip of the sentence.
export function daysOf(state: Pick<SiteState, "range" | "from" | "to">): { from: number; to: number } | undefined {
  return state.range === NOTE_RANGE && state.from !== null && state.to !== null
    ? { from: state.from, to: state.to }
    : undefined;
}

// Realtime draws page views per minute, whatever metric is chosen.
// Hourly bars have no visit duration, so fall back to the default metric while keeping the URL metric.
export function chartMetric(state: Pick<SiteState, "metric">, kind: string | null): string {
  if (kind === "minute") return "views";
  if (kind === "hour" && state.metric === "visit-duration") return DEFAULT_METRIC;
  return state.metric;
}

export function seriesOf(state: Shown, kind: string | null, today: number, nowMs: number): Bucket[] {
  const stats = state.stats;
  if (!stats) return [];
  if (kind === "hour") {
    const day = state.from as number;
    const { fromHour, toHour } = dayHours((state.siteZone ?? UTC_SITE_ZONE).offsets, day);
    return hourBuckets(state.hours ?? [], day, fromHour, toHour, nowMs);
  }
  if (kind === "minute") return minuteBuckets(state.realtime?.minutes ?? []);
  if (state.range === NOTE_RANGE) return noteBuckets(stats.days, state.day as number, today, stats.durations);
  return buckets(stats.days, state.range, stats.from, stats.to, stats.durations);
}

export function previousSeriesOf(
  { range, previousRows, siteZone }: Pick<SiteState, "range" | "previousRows"> & { siteZone?: SiteState["siteZone"] },
  kind: string | null,
): Bucket[] {
  if ((kind === "day" || kind === "month") && previousRows?.kind === "days") {
    return buckets(previousRows.days, range, previousRows.from, previousRows.to, previousRows.durations);
  }
  if (kind === "hour" && previousRows?.kind === "hours") {
    const { fromHour, toHour } = dayHours((siteZone ?? UTC_SITE_ZONE).offsets, previousRows.day);
    return hourBuckets(previousRows.hours, previousRows.day, fromHour, toHour, Infinity);
  }
  return [];
}
