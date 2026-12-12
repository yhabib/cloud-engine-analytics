import type { Count } from "@cloud-engine-analytics/shared/metrics.ts";
import { formatMetric, metricValue } from "./shared.ts";

export type TileChange = {
  pct: number;
  direction: "up" | "down" | "same";
  good: boolean | null;
  text: string;
  label: string;
  previous: string;
};

export function tileChange(
  current: Partial<Count> | null | undefined,
  previous: Partial<Count> | null | undefined,
  metric: string,
  compared = "the previous period",
): TileChange | null {
  if (previous == null) return null;
  const cur = metricValue(current, metric);
  const base = metricValue(previous, metric);
  if (cur === null || base === null || base === 0) return null;

  const pct = Math.round((100 * (cur - base)) / base);
  const previousValue = formatMetric(base, metric);
  if (pct === 0) {
    return {
      pct: 0,
      direction: "same",
      good: null,
      text: "→ 0%",
      label: `Same as ${compared}`,
      previous: previousValue,
    };
  }
  const up = pct > 0;
  const amount = `${Math.abs(pct).toLocaleString("en-US")}%`;
  return {
    pct,
    direction: up ? "up" : "down",
    good: metric === "bounce-rate" ? !up : up,
    text: `${up ? "↑" : "↓"} ${amount}`,
    label: `${up ? "Up" : "Down"} ${amount} from ${compared}`,
    previous: previousValue,
  };
}
