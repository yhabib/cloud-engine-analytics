// The sentence at the top of the dashboard and the line below it.
// Pure: returns HTML strings. Every value that comes from outside goes through escape.

import { escape } from "./chart.js";
import { METRICS } from "./metrics.js";
import { formatMetric, metricValue, unitOf } from "./metrics.js";
import { RANGES, DEFAULT_RANGE } from "./range.js";

const DAY_MS = 86400000;
const dayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "long",
  month: "short",
  day: "numeric",
});
const monthFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long" });

const CHEVRON =
  '<svg class="say-chev" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function chip(pick, inner) {
  return `<button type="button" class="say-tok" data-pick="${pick}" aria-haspopup="menu" aria-expanded="false">${inner}${CHEVRON}</button>`;
}

export function sayHtml({ site, metric, value, rangeId, bucket } = {}) {
  const siteChip = chip("site", escape(site));
  const metricChip = chip(
    "metric",
    `<span class="say-num">${escape(formatMetric(value, metric))}</span> ${escape(unitOf(value, metric))}`,
  );
  if (bucket) {
    const date = new Date(bucket.start * DAY_MS);
    const when =
      rangeId === "12m"
        ? `in ${monthFormat.format(date)}`
        : `on <span class="say-day">${dayFormat.format(date)}</span>`;
    return `${siteChip} had ${metricChip} ${when}.`;
  }
  const range = RANGES.find((r) => r.id === rangeId) ?? RANGES.find((r) => r.id === DEFAULT_RANGE);
  return `${siteChip} had ${metricChip} in the ${chip("range", escape(range.phrase))}.`;
}

export function subHtml(total, metric) {
  return METRICS.filter((m) => m.id !== metric)
    .map((m) => {
      const value = metricValue(total, m.id);
      return `<button type="button" class="say-sub-btn" data-metric="${m.id}"><b class="say-num">${escape(formatMetric(value, m.id))}</b> ${escape(unitOf(value, m.id))}</button>`;
    })
    .join('<span class="say-dot" aria-hidden="true"></span>');
}
