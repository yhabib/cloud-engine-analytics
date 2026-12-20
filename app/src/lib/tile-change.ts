import type { Count } from "@cloud-engine-analytics/shared/metrics.ts";
import { formatMetric, metricValue } from "./shared.ts";

export type TileChange = {
  pct: number;
  // "new": there is a value now and no data in the period before, so there is no percent.
  direction: "up" | "down" | "same" | "new";
  good: boolean | null;
  text: string;
  label: string;
  // The value before, formatted. Empty for "new".
  previous: string;
};

export const NO_DATA_BEFORE = "No data in the period before";

export const isEmpty = (count: Partial<Count> | null | undefined) =>
  !count || !(count.views || count.sessions || count.visitors);

// The change of one metric against the compared period. Null when no change can be given:
// no value now, or a period before that has data but no value for this metric.
// Two empty periods are "the same" for each metric, also for a rate that has no value then.
export function tileChange(
  current: Partial<Count> | null | undefined,
  previous: Partial<Count> | null | undefined,
  metric: string,
  compared = "the previous period",
): TileChange | null {
  const cur = metricValue(current, metric);
  if (cur === null) return previous && isEmpty(current) && isEmpty(previous) ? same(compared, "–") : null;
  const base = previous == null ? null : metricValue(previous, metric);
  if (base === null || base === 0) {
    if (cur === 0 && base === 0) return same(compared, formatMetric(base, metric));
    if (cur === 0 || !isEmpty(previous)) return null;
    return { pct: 0, direction: "new", good: null, text: "New", label: NO_DATA_BEFORE, previous: "" };
  }

  const pct = Math.round((100 * (cur - base)) / base);
  const previousValue = formatMetric(base, metric);
  if (pct === 0) return same(compared, previousValue);
  const up = pct > 0;
  const amount = `${Math.abs(pct).toLocaleString("en-US")}%`;
  return {
    pct,
    direction: up ? "up" : "down",
    good: metric === "bounce-rate" ? !up : up,
    text: `${up ? "▲" : "▼"} ${amount}`,
    label: `${up ? "Up" : "Down"} ${amount} from ${compared}`,
    previous: previousValue,
  };
}

function same(compared: string, previous: string): TileChange {
  return { pct: 0, direction: "same", good: null, text: "0%", label: `Same as ${compared}`, previous };
}
