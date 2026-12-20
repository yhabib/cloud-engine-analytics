import { useEffect, useState } from "preact/hooks";
import { bucketWhen } from "../lib/plot.ts";
import { type Bucket, formatMetric, metricValue, type SiteTimeZone, unitOf } from "../lib/shared.ts";
import type { DayTop } from "../lib/spikes.ts";
import { tileChange } from "../lib/tile-change.ts";
import type { Zone } from "../lib/zone.ts";
import type { SiteActions } from "./types.ts";

// The top source and page of a day: undefined while loading, null on failure.
export function useDayTop(day: number | undefined, dayTop: SiteActions["dayTop"]): DayTop | null | undefined {
  const [state, setState] = useState<{ day: number; top: DayTop | null } | null>(null);
  useEffect(() => {
    if (day === undefined) return;
    let active = true;
    dayTop(day).then(
      (top) => active && setState({ day, top }),
      () => active && setState({ day, top: null }),
    );
    return () => {
      active = false;
    };
  }, [day, dayTop]);
  if (day === undefined) return undefined;
  return state?.day === day ? state.top : undefined;
}

const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export type TipData = {
  bucket: Bucket;
  previous: Bucket | undefined;
  partial: boolean;
  note: string | undefined;
  top: DayTop | null | undefined;
};

// Visual only: the aria-live texts carry the same words for a screen reader.
export function ChartTip({
  data,
  kind,
  metric,
  zone,
  site,
  tipRef,
}: {
  data: TipData;
  kind: string;
  metric: string;
  zone: Zone;
  site: SiteTimeZone;
  tipRef: (el: HTMLDivElement | null) => void;
}) {
  const { bucket, previous, partial, note, top } = data;
  const value = metricValue(bucket, metric) ?? 0;
  const before = previous ? metricValue(previous, metric) : null;
  const change = previous && !partial ? tileChange(bucket, previous, metric) : null;
  const pct = change?.pct ?? 0;
  const tone = change?.good == null ? "ink-2" : change.good ? "up" : "down";
  const isDay = kind === "day";
  return (
    <div class="plot-tip" ref={tipRef} aria-hidden="true">
      <div class="plot-tip-date">
        {upper(bucketWhen(bucket, kind, zone, site))}
        {partial ? ", so far" : ""}
      </div>
      <div class="plot-tip-val">
        <b>{formatMetric(value, metric)}</b>
        <span>{unitOf(value, metric)}</span>
      </div>
      {previous && before !== null && (
        <>
          <div class="plot-tip-row">
            <span>
              <i class="plot-tip-key" />
              {upper(bucketWhen(previous, kind, zone, site, true))}
            </span>
            <b>{formatMetric(before, metric)}</b>
          </div>
          {!partial && (
            <div class="plot-tip-row">
              <span>Change</span>
              <b style={{ color: `var(--dash-${tone})` }}>
                {change?.direction === "new" ? "New" : `${pct > 0 ? "+" : pct < 0 ? "−" : ""}${Math.abs(pct)}%`}
              </b>
            </div>
          )}
        </>
      )}
      {isDay && top !== null && (
        <>
          <hr />
          <div class="plot-tip-row">
            <span>Top source</span>
            <b>{top === undefined ? "…" : (top.source ?? "none")}</b>
          </div>
          <div class="plot-tip-row">
            <span>Top page</span>
            <b>{top === undefined ? "…" : (top.page ?? "none")}</b>
          </div>
        </>
      )}
      {isDay && note && <div class="plot-tip-note">Note: {note}</div>}
    </div>
  );
}
