// The words of the site headline for a range. Pure module: no DOM, no Preact.
import type { Count } from "@cloud-engine-analytics/shared/metrics.ts";
import { formatMetric, metricValue, RANGES, unitOf } from "./shared.ts";

export type Headline = {
  verb: "has" | "had";
  // "a " or "an " before a bounce rate, else "".
  article: string;
  // The number as shown: "no", "1", "12", "1,234", "42%".
  num: string;
  // "visitor", "visitors", "page views", ...
  unit: string;
  // Words before the range phrase ("in the " for 7d, 30d and 12m).
  lead: string;
  phrase: string;
};

const IN_THE = new Set(["7d", "30d", "12m"]);

// "a 42%", "an 8%": the article follows the spoken number.
export function articleFor(value: number | null | undefined, metric: string): string {
  if (metric !== "bounce-rate" || value === null || value === undefined) return "";
  return /^(8\d?|11|18)%$/.test(formatMetric(value, metric)) ? "an " : "a ";
}

/** The Realtime headline: the live count in the present tense. */
export function realtimeHeadline(live: number): Headline {
  const range = RANGES.find((r) => r.id === "realtime");
  return {
    verb: "has",
    article: "",
    num: live === 0 ? "no" : live.toLocaleString("en-US"),
    unit: live === 1 ? "visitor" : "visitors",
    lead: "",
    phrase: range?.phrase ?? "right now",
  };
}

/** The headline of a range from RANGES: the live count in Realtime, else the metric value. */
export function headline(input: { rangeId: string; metric: string; total: Count; live?: number | null }): Headline {
  const range = RANGES.find((r) => r.id === input.rangeId);
  if (range?.id === "realtime") return realtimeHeadline(input.live ?? 0);
  const value = metricValue(input.total, input.metric);
  const noValue =
    (input.metric === "bounce-rate" || input.metric === "visit-duration") && (value === null || value === undefined);
  return {
    verb: "had",
    article: articleFor(value, input.metric),
    num: noValue ? "no" : formatMetric(value, input.metric),
    unit: unitOf(value, input.metric),
    lead: IN_THE.has(input.rangeId) ? "in the " : "",
    phrase: range?.phrase ?? "",
  };
}

/** The headline as plain text. */
export function headlineText(site: string, h: Headline): string {
  return `${site} ${h.verb} ${h.article}${h.num} ${h.unit} ${h.lead}${h.phrase}.`;
}
