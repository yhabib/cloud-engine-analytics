import { Sparkline } from "../components/Sparkline.tsx";
import { type Bucket, type Count, formatMetric, METRICS, metricValue } from "../lib/shared.ts";
import { tileChange } from "../lib/tile-change.ts";

const VISITORS_NOTE = "Visitors are the sum of each day's unique visitors: someone who came on two days counts twice.";

export function MetricRow({
  count,
  current,
  previous,
  series,
  metric,
  stale,
  selectable,
  multiDay,
  keepNoteSpace,
  holdChanges,
  onPick,
}: {
  count: Count;
  current: Partial<Count> | null;
  previous: Partial<Count> | null;
  series: readonly (Bucket | Count)[];
  metric: string;
  stale: boolean;
  selectable: boolean;
  multiDay: boolean;
  // Keep the room of the hidden visitors note and changes, so the chart stays still under the pointer.
  keepNoteSpace: boolean;
  holdChanges: boolean;
  onPick: (id: string) => void;
}) {
  const elapsed = series.filter((b) => !("future" in b && b.future));
  const note = multiDay;
  const tiles = METRICS.map(({ id, unit }) => {
    const visitorsNote = note && id === "visitors" ? { title: VISITORS_NOTE, "aria-describedby": "visitors-note" } : {};
    const change = tileChange(current, previous, id);
    const inner = (
      <>
        <span class="metric-label">{unit.charAt(0).toUpperCase() + unit.slice(1)}</span>
        <b class="metric-num">{formatMetric(metricValue(count, id), id)}</b>
        {change && holdChanges && (
          <span class="metric-change is-held" aria-hidden="true">
            {change.text}
          </span>
        )}
        {change && !holdChanges && (
          <span
            class={`metric-change metric-change--${change.good === null ? "same" : change.good ? "good" : "bad"}`}
            role="img"
            aria-label={change.label}
          >
            {change.text}
          </span>
        )}
        <Sparkline values={elapsed.map((value) => metricValue(value, id) ?? 0)} label="" />
      </>
    );
    return selectable ? (
      <button
        key={id}
        type="button"
        class="metric-btn"
        data-metric={id}
        {...visitorsNote}
        aria-pressed={id === metric}
        onClick={() => onPick(id)}
      >
        {inner}
      </button>
    ) : (
      <div key={id} class="metric-tile" data-metric={id} {...visitorsNote}>
        {inner}
      </div>
    );
  });
  const row = (
    <fieldset
      id="metrics"
      class={`metric-row${selectable ? "" : " metric-row--plain"}${stale ? " is-stale" : ""}`}
      aria-label="Metrics"
    >
      {tiles}
    </fieldset>
  );
  return (
    <>
      {!selectable && <p class="metric-window">Today (UTC)</p>}
      {row}
      {note ? (
        <p class="metric-window" id="visitors-note" data-visitors-note>
          {VISITORS_NOTE}
        </p>
      ) : (
        keepNoteSpace && (
          <p class="metric-window is-held" aria-hidden="true">
            {VISITORS_NOTE}
          </p>
        )
      )}
    </>
  );
}
