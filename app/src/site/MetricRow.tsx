import { Sparkline } from "../components/Sparkline.tsx";
import { type Bucket, type Count, formatMetric, METRICS, metricValue } from "../lib/shared.ts";

export function MetricRow({
  count,
  series,
  metric,
  stale,
  onPick,
}: {
  count: Count;
  series: readonly (Bucket | Count)[];
  metric: string;
  stale: boolean;
  onPick: (id: string) => void;
}) {
  const elapsed = series.filter((b) => !("future" in b && b.future));
  return (
    <fieldset id="metrics" class={stale ? "metric-row is-stale" : "metric-row"} aria-label="Metrics">
      {METRICS.map(({ id, unit }) => (
        <button
          key={id}
          type="button"
          class="metric-btn"
          data-metric={id}
          aria-pressed={id === metric}
          onClick={() => onPick(id)}
        >
          <span class="metric-label">{unit.charAt(0).toUpperCase() + unit.slice(1)}</span>
          <b class="metric-num">{formatMetric(metricValue(count, id), id)}</b>
          <Sparkline values={elapsed.map((value) => metricValue(value, id) ?? 0)} label="" />
        </button>
      ))}
    </fieldset>
  );
}
