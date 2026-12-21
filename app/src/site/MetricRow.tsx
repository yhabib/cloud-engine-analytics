import type { Count } from "@cloud-engine-analytics/shared/metrics.ts";
import { formatMetric, METRICS, metricValue } from "../lib/shared.ts";
import { tileChange } from "../lib/tile-change.ts";

export const VISITORS_NOTE =
  "Visitors are the sum of each day's unique visitors: someone who came on two days counts twice.";

export function MetricRow({
  count,
  current,
  previous,
  compared,
  metric,
  stale,
  selectable,
  durationSelectable,
  multiDay,
  durationNote,
  onPick,
  zoneName,
}: {
  // The totals of the period. They stay while the pointer reads a day in the chart.
  count: Count;
  current: Partial<Count> | null;
  previous: Partial<Count> | null;
  // The name of the compared period, or null when the comparison is off.
  compared: string | null;
  metric: string;
  stale: boolean;
  selectable: boolean;
  durationSelectable?: boolean;
  multiDay: boolean;
  zoneName: string;
  durationNote: string | undefined;
  onPick: (id: string) => void;
}) {
  const canPickDuration = durationSelectable ?? selectable;
  const tiles = METRICS.map(({ id, unit }, n) => {
    const isDuration = id === "visit-duration";
    const tileSelectable = isDuration ? selectable && canPickDuration : selectable;
    const describeVisitors = multiDay && id === "visitors";
    const note = {
      title: describeVisitors ? VISITORS_NOTE : isDuration ? durationNote : undefined,
      "aria-describedby": describeVisitors ? "visitors-note" : undefined,
    };
    // With no data in the period before, the tiles have no change line: the chart foot says it one time.
    const found = compared === null ? null : tileChange(current, previous, id, compared);
    const change = found?.direction === "new" ? null : found;
    const tone = change?.good == null ? "same" : change.good ? "good" : "bad";
    const inner = (
      <>
        <span class="metric-label">{unit.charAt(0).toUpperCase() + unit.slice(1)}</span>
        <b class="metric-num">{formatMetric(metricValue(count, id), id)}</b>
        {/* The line keeps its room when it is empty, so the tiles have one height. */}
        <span
          class={change ? `metric-change metric-change--${tone}` : "metric-change"}
          aria-hidden={(!change && (selectable || n > 0)) || undefined}
        >
          {change && (
            <span role="img" aria-label={change.label} title={`from ${change.previous}`}>
              {change.text}
            </span>
          )}
          {/* Realtime has no comparison: the line of the first tile says which day the tiles count. */}
          {!selectable && n === 0 && <span class="metric-window">Today ({zoneName})</span>}
        </span>
      </>
    );
    return tileSelectable ? (
      <button
        key={id}
        type="button"
        class="metric-btn"
        data-metric={id}
        {...note}
        aria-pressed={id === metric}
        onClick={() => onPick(id)}
      >
        {inner}
      </button>
    ) : (
      <div key={id} class="metric-tile" data-metric={id} {...note}>
        {inner}
      </div>
    );
  });
  return (
    <fieldset
      id="metrics"
      class={`metric-row${selectable ? "" : " metric-row--plain"}${stale ? " is-stale" : ""}`}
      aria-label="Metrics"
    >
      {tiles}
    </fieldset>
  );
}
