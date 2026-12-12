import type { Count } from "@cloud-engine-analytics/shared/metrics.ts";
import { formatMetric, METRICS, metricValue } from "../lib/shared.ts";
import { tileChange } from "../lib/tile-change.ts";

export const VISITORS_NOTE =
  "Visitors are the sum of each day's unique visitors: someone who came on two days counts twice.";

export function MetricRow({
  count,
  rangeCount,
  current,
  previous,
  compared,
  metric,
  stale,
  selectable,
  durationSelectable,
  multiDay,
  holdChanges,
  durationNote,
  onPick,
  zoneName,
}: {
  count: Count;
  rangeCount?: Count;
  current: Partial<Count> | null;
  previous: Partial<Count> | null;
  compared: string | null;
  metric: string;
  stale: boolean;
  selectable: boolean;
  durationSelectable?: boolean;
  multiDay: boolean;
  zoneName: string;
  // Keep the room of the hidden changes so the chart stays still under the pointer.
  holdChanges: boolean;
  durationNote: string | undefined;
  onPick: (id: string) => void;
}) {
  const canPickDuration = durationSelectable ?? selectable;
  const tiles = METRICS.map(({ id, unit }) => {
    const isDuration = id === "visit-duration";
    const tileSelectable = isDuration ? selectable && canPickDuration : selectable;
    const shownCount = isDuration && !tileSelectable ? (rangeCount ?? count) : count;
    const describeVisitors = multiDay && id === "visitors";
    const note = {
      title: describeVisitors ? VISITORS_NOTE : isDuration ? durationNote : undefined,
      "aria-describedby": describeVisitors ? "visitors-note" : undefined,
    };
    const change = compared === null ? null : tileChange(current, previous, id, compared);
    const tone = change?.good == null ? "same" : change.good ? "good" : "bad";
    const inner = (
      <>
        <span class="metric-label">{unit.charAt(0).toUpperCase() + unit.slice(1)}</span>
        <b class="metric-num">{formatMetric(metricValue(shownCount, id), id)}</b>
        {change && (
          <span
            class={`metric-change ${holdChanges ? "is-held" : `metric-change--${tone}`}`}
            aria-hidden={holdChanges || undefined}
          >
            <span role="img" aria-label={change.label}>
              {change.text}
            </span>
            <span class="metric-change-from">from {change.previous}</span>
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
    <>
      {!selectable && <p class="metric-window">Today ({zoneName})</p>}
      <fieldset
        id="metrics"
        class={`metric-row${selectable ? "" : " metric-row--plain"}${stale ? " is-stale" : ""}`}
        aria-label="Metrics"
      >
        {tiles}
      </fieldset>
    </>
  );
}
