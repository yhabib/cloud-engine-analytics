import type { Count } from "@cloud-engine-analytics/shared/metrics.ts";
import { formatMetric, METRICS, metricValue } from "../lib/shared.ts";
import { tileChange } from "../lib/tile-change.ts";
import { room } from "./room.ts";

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
  // With no data in the period before, the tiles have no change: the chart foot says it one time.
  const changes = METRICS.map(({ id }) => {
    const found = compared === null ? null : tileChange(current, previous, id, compared);
    return found?.direction === "new" ? null : found;
  });
  // The line under the numbers: a change, or the day of Realtime. With no use for it, the row on screen keeps its
  // room (an answer does not move the page), and a row that starts without it has label and number only.
  const lined = !selectable || changes.some(Boolean) || room.line;
  room.line = lined;
  const tiles = METRICS.map(({ id, unit }, n) => {
    const isDuration = id === "visit-duration";
    const tileSelectable = isDuration ? selectable && canPickDuration : selectable;
    const describeVisitors = multiDay && id === "visitors";
    const note = {
      title: describeVisitors ? VISITORS_NOTE : isDuration ? durationNote : undefined,
      "aria-describedby": describeVisitors ? "visitors-note" : undefined,
    };
    const change = changes[n];
    const tone = change?.good == null ? "same" : change.good ? "good" : "bad";
    const inner = (
      <>
        <span class="metric-label">{unit.charAt(0).toUpperCase() + unit.slice(1)}</span>
        <b class="metric-num">{formatMetric(metricValue(count, id), id)}</b>
        {/* An empty line keeps its room, so the tiles have one height. */}
        {lined && (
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
        )}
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
      class={`metric-row${selectable ? "" : " metric-row--plain"}${lined ? "" : " metric-row--bare"}${stale ? " is-stale" : ""}`}
      aria-label="Metrics"
      // For the shape of the next load: this report has no use for the change line.
      data-plain={selectable && !stale && !changes.some(Boolean) ? "" : undefined}
    >
      {tiles}
    </fieldset>
  );
}
