// The series that the chart and the sentence of the site page draw from a state. Pure: no DOM.
import { type Bucket, buckets, hourBuckets, minuteBuckets, NOTE_RANGE, noteBuckets, seriesKind } from "./shared.ts";
import type { SiteState } from "../site/types.ts";

type Shown = Pick<SiteState, "range" | "from" | "to" | "day" | "metric" | "stats" | "hours" | "realtime">;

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
export function chartMetric(state: Pick<SiteState, "metric">, kind: string | null): string {
  return kind === "minute" ? "views" : state.metric;
}

export function seriesOf(state: Shown, kind: string | null, today: number, nowMs: number): Bucket[] {
  const stats = state.stats;
  if (!stats) return [];
  if (kind === "hour") return hourBuckets(state.hours ?? [], state.from as number, nowMs);
  if (kind === "minute") return minuteBuckets(state.realtime?.minutes ?? []);
  if (state.range === NOTE_RANGE) return noteBuckets(stats.days, state.day as number, today);
  return buckets(stats.days, state.range, stats.from, stats.to);
}

export function previousSeriesOf(
  { range, previousRows }: Pick<SiteState, "range" | "previousRows">,
  kind: string | null,
): Bucket[] {
  if ((kind === "day" || kind === "month") && previousRows?.kind === "days") {
    return buckets(previousRows.days, range, previousRows.from, previousRows.to);
  }
  if (kind === "hour" && previousRows?.kind === "hours") {
    return hourBuckets(previousRows.hours, previousRows.fromHour / 24, Infinity);
  }
  return [];
}
