// @ts-check
// The sentence at the top of the dashboard.
// Pure: returns Html.

import { html, raw } from "@cloud-engine-analytics/shared/ui/html.ts";
import { formatMetric, unitOf } from "@cloud-engine-analytics/shared/metrics.js";
import { RANGES, DEFAULT_RANGE, NOTE_RANGE } from "@cloud-engine-analytics/shared/range.js";
import { hourLabel, hourDay, zoneName } from "./zone.js";

/** @typedef {import("@cloud-engine-analytics/shared/range.js").Bucket} Bucket */

const IN_THE = new Set(["7d", "30d", "12m"]);
const DAY_MS = 86400000;
const dayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "long",
  month: "short",
  day: "numeric",
});
const isoFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  year: "numeric",
});
/** @param {number} day */
const fmtIso = (day) => isoFormat.format(new Date(day * DAY_MS));
const shortDay = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const monthFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long" });

const CHEVRON = raw(
  '<svg class="say-chev" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
);

// Breaks the sentence after the metric chip; say.css hides it below 900px.
const BREAK = raw('<br class="say-br"> ');

/**
 * @param {string} pick
 * @param {import("@cloud-engine-analytics/shared/ui/html.ts").Html} inner
 */
function chip(pick, inner) {
  return html`<button type="button" class="say-tok" data-pick="${pick}" aria-haspopup="menu" aria-expanded="false">${inner}${CHEVRON}</button>`;
}

// "a 42%", "an 8%": the article follows the spoken number.
/**
 * @param {number | null | undefined} value
 * @param {string | undefined} metric
 */
function articleFor(value, metric) {
  if (metric !== "bounce-rate" || value === null || value === undefined) return "";
  return /^(8\d?|11|18)%$/.test(formatMetric(value, metric)) ? "an " : "a ";
}

/**
 * @param {{ site?: string | null, rangeId?: string }} [options]
 */
export function pageTitle({ site, rangeId } = {}) {
  if (!site) return "Dashboard";
  const range = /** @type {(typeof RANGES)[number]} */ (
    RANGES.find((r) => r.id === rangeId) ?? RANGES.find((r) => r.id === DEFAULT_RANGE)
  );
  return `${site} \u00b7 ${range.label}`;
}

/**
 * @param {{ site?: string | null, metric?: string, value?: number | null, rangeId?: string, bucket?: Bucket | null, kind?: string | null, from?: number | null, to?: number | null, days?: { from: number, to: number }, zone?: string, timeZone?: string }} [options]
 */
export function sayHtml({ site, metric, value, rangeId, bucket, kind, from, to, days, zone, timeZone } = {}) {
  const siteChip = chip("site", html`${site}`);
  const noRate = metric === "bounce-rate" && (value === null || value === undefined);
  const metricChip = chip(
    "metric",
    html`<span class="say-num">${noRate ? "no" : formatMetric(value, metric)}</span> ${unitOf(value, metric)}`,
  );
  if (bucket) {
    const date = new Date(/** @type {number} */ (bucket.start) * DAY_MS);
    /** @param {number} h */
    const hh = (h) => String(h % 24).padStart(2, "0");
    const when =
      bucket.hour != null && zone === "local"
        ? html`from ${hourLabel(bucket.hour, zone, { timeZone })} to ${hourLabel(bucket.hour + 1, zone, { timeZone })} on ${hourDay(bucket.hour, zone, { timeZone })} (${zoneName(zone, { timeZone })})`
        : bucket.hour != null
          ? html`from ${hh(bucket.hour)}:00 to ${hh(bucket.hour + 1)}:00 UTC`
          : bucket.minute != null
            ? html`at ${bucket.label} UTC`
            : kind === "month" || rangeId === "12m"
              ? html`in ${monthFormat.format(date)}`
              : html`on <span class="say-day">${dayFormat.format(date)}</span>`;
    return html`${siteChip} had ${articleFor(value, metric)}${metricChip}${BREAK}${when}.`;
  }
  if (rangeId === "custom") {
    const phrase =
      from === to
        ? `on ${fmtIso(/** @type {number} */ (from))}`
        : `from ${fmtIso(/** @type {number} */ (from))} to ${fmtIso(/** @type {number} */ (to))}`;
    return html`${siteChip} had ${articleFor(value, metric)}${metricChip}${BREAK}${chip("range", html`${phrase}`)}.`;
  }
  if (rangeId === NOTE_RANGE && days) {
    const phrase = `${shortDay.format(new Date(days.from * DAY_MS))} to ${shortDay.format(new Date(days.to * DAY_MS))}`;
    return html`${siteChip} had ${articleFor(value, metric)}${metricChip}${BREAK}from ${chip("range", html`${phrase}`)}.`;
  }
  const range = /** @type {(typeof RANGES)[number]} */ (
    RANGES.find((r) => r.id === rangeId) ?? RANGES.find((r) => r.id === DEFAULT_RANGE)
  );
  return html`${siteChip} had ${articleFor(value, metric)}${metricChip}${BREAK}${IN_THE.has(range.id) ? "in the " : ""}${chip("range", html`${range.phrase}`)}.`;
}
