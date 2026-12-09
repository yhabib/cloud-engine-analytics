import type { Count } from "@cloud-engine-analytics/shared/metrics.ts";
import { Sparkline } from "../components/Sparkline.tsx";
import { type Bucket, formatMetric, METRICS, metricValue } from "../lib/shared.ts";
import { tileChange } from "../lib/tile-change.ts";

const VISITORS_NOTE = "Visitors are the sum of each day's unique visitors: someone who came on two days counts twice.";
const DAY_MS = 86400000;
const durationDateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});

export function MetricRow({
  count,
  rangeCount,
  current,
  previous,
  series,
  metric,
  stale,
  selectable,
  durationSelectable,
  multiDay,
  keepNoteSpace,
  holdChanges,
  durationNoteDay,
  onPick,
  zoneName,
}: {
  count: Count;
  rangeCount?: Count;
  current: Partial<Count> | null;
  previous: Partial<Count> | null;
  series: readonly (Bucket | Count)[];
  metric: string;
  stale: boolean;
  selectable: boolean;
  durationSelectable?: boolean;
  multiDay: boolean;
  zoneName: string;
  // Keep the room of the hidden visitors note and changes, so the chart stays still under the pointer.
  keepNoteSpace: boolean;
  holdChanges: boolean;
  durationNoteDay?: number | null;
  onPick: (id: string) => void;
}) {
  const elapsed = series.filter((b) => !("future" in b && b.future));
  const note = multiDay;
  const canPickDuration = durationSelectable ?? selectable;
  const tiles = METRICS.map(({ id, unit }) => {
    const isDuration = id === "visit-duration";
    const tileSelectable = isDuration ? selectable && canPickDuration : selectable;
    const shownCount = isDuration && !tileSelectable ? (rangeCount ?? count) : count;
    const visitorsNote = note && id === "visitors" ? { title: VISITORS_NOTE, "aria-describedby": "visitors-note" } : {};
    const change = tileChange(current, previous, id);
    const showSparkline = !isDuration || tileSelectable;
    const inner = (
      <>
        <span class="metric-label">{unit.charAt(0).toUpperCase() + unit.slice(1)}</span>
        <b class="metric-num">{formatMetric(metricValue(shownCount, id), id)}</b>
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
        {showSparkline && <Sparkline values={elapsed.map((value) => metricValue(value, id) ?? 0)} label="" />}
      </>
    );
    return tileSelectable ? (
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
      {!selectable && <p class="metric-window">Today ({zoneName})</p>}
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
      {durationNoteDay != null && (
        <p class="metric-window" data-duration-note>
          Visit duration is counted from {durationDateFormat.format(new Date(durationNoteDay * DAY_MS))}.
        </p>
      )}
    </>
  );
}
