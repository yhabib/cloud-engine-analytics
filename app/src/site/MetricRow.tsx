import { Sparkline } from "../components/Sparkline.tsx";
import { type Bucket, type Count, formatMetric, METRICS, metricValue } from "../lib/shared.ts";

const VISITORS_NOTE = "Visitors are the sum of each day's unique visitors: someone who came on two days counts twice.";

export function MetricRow({
  count,
  series,
  metric,
  stale,
  selectable,
  multiDay,
  onPick,
}: {
  count: Count;
  series: readonly (Bucket | Count)[];
  metric: string;
  stale: boolean;
  selectable: boolean;
  multiDay: boolean;
  onPick: (id: string) => void;
}) {
  const elapsed = series.filter((b) => !("future" in b && b.future));
  const note = multiDay;
  const tiles = METRICS.map(({ id, unit }) => {
    const visitorsNote = note && id === "visitors" ? { title: VISITORS_NOTE, "aria-describedby": "visitors-note" } : {};
    const inner = (
      <>
        <span class="metric-label">{unit.charAt(0).toUpperCase() + unit.slice(1)}</span>
        <b class="metric-num">{formatMetric(metricValue(count, id), id)}</b>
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
      {note && (
        <p class="metric-window" id="visitors-note" data-visitors-note>
          {VISITORS_NOTE}
        </p>
      )}
    </>
  );
}
