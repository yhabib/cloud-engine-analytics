// The words of the site headline for a range. Pure module: no DOM, no Preact.
import type { Count } from "@cloud-engine-analytics/shared/metrics.ts";
import { type Bucket, formatMetric, metricValue, NOTE_RANGE, RANGES, unitOf } from "./shared.ts";
import { tileChange } from "./tile-change.ts";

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

export type Subline = {
  // "Up 19%" or "Down 8%" (good tells the colour), "The same" (good null), or null without a comparison.
  change: { text: string; good: boolean | null } | null;
  // The words after the change, or the whole line when there is no change.
  rest: string;
  // "The best day was Tuesday, Dec 2, with 412.", or "".
  best: string;
};

const COMPARED: Record<string, string> = {
  today: "the same hours yesterday",
  yesterday: "the day before",
  "7d": "the 7 days before",
  "30d": "the 30 days before",
  "12m": "the 12 months before",
  mtd: "the same days last month",
};
const COUNTS = new Set(["visitors", "views", "sessions"]);
const dayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "long",
  month: "short",
  day: "numeric",
});

function comparedWith(rangeId: string, days: number): string | null {
  if (rangeId === "custom") return days <= 1 ? "the day before" : `the ${days.toLocaleString("en-US")} days before`;
  return COMPARED[rangeId] ?? null;
}

// The earliest day with the most; null when every day is 0.
function bestDay(series: readonly Bucket[], metric: string): string {
  const elapsed = series.filter((b) => !b.future && b.start !== undefined);
  if (elapsed.length < 2) return "";
  let top: Bucket | null = null;
  let max = 0;
  for (const b of elapsed) {
    const n = Number(metricValue(b, metric)) || 0;
    if (n > max) {
      max = n;
      top = b;
    }
  }
  if (!top) return "";
  return `The best day was ${dayFormat.format(new Date((top.start as number) * 86400000))}, with ${max.toLocaleString("en-US")}.`;
}

/** The second line under the sentence: the change against the period before, and the best day. */
export function subline(input: {
  rangeId: string;
  metric: string;
  current: Partial<Count> | null | undefined;
  previous: Partial<Count> | null | undefined;
  // Days of a custom range.
  days?: number;
  // The bars when they are shown by day, else empty.
  series?: readonly Bucket[];
}): Subline {
  const none: Subline = { change: null, rest: "", best: "" };
  if (input.rangeId === "realtime") {
    return {
      ...none,
      rest: "The chart shows page views per minute. The tiles show today so far.",
    };
  }
  if (input.rangeId === NOTE_RANGE) return none;
  const compared = comparedWith(input.rangeId, input.days ?? 1);
  const best = COUNTS.has(input.metric) ? bestDay(input.series ?? [], input.metric) : "";
  const change = compared ? tileChange(input.current, input.previous, input.metric) : null;
  if (!compared || !change) return { ...none, best };
  if (change.pct === 0)
    return {
      change: { text: "The same", good: null },
      rest: ` as ${compared}.`,
      best,
    };
  const amount = `${Math.abs(change.pct).toLocaleString("en-US")}%`;
  return {
    change: {
      text: `${change.direction === "up" ? "Up" : "Down"} ${amount}`,
      good: change.good,
    },
    rest: ` on ${compared}.`,
    best,
  };
}
