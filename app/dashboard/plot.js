// @ts-check
// The dashboard bar chart with scrub. Pure helpers first, then mountChart.
import { seriesKind } from "./range.js";
import { hourLabel } from "./zone.js";
import { metricValue, formatMetric, unitOf } from "./metrics.js";

/** @typedef {import("./range.js").Bucket} Bucket */
/** @typedef {{ kind?: string, zone?: string, timeZone?: string }} AxisOptions */
/** @typedef {AxisOptions & { metric?: string, rangeId?: string, spikes?: boolean[] }} ChartOptions */
/**
 * @typedef {{
 *   update(series: Bucket[], options?: ChartOptions): void,
 *   scrub(index: number | null, announce?: boolean): void,
 *   step(delta: number): void,
 *   index(): number | null,
 * }} Chart
 */

const DAY_MS = 86400000;
const shortWeekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });
const shortMonth = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });

/**
 * Top of the scale: the first of 1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8 times a power of ten
 * at or above max. With whole (a count) the half must be a whole number too.
 * @param {number} max
 * @param {boolean} whole
 */
export function niceMax(max, whole) {
  const m = Number(max);
  const x = m > 0 ? m : 1;
  const p = 10 ** Math.floor(Math.log10(x));
  for (const q of [p, 10 * p]) {
    for (const s of [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8]) {
      const v = Number((s * q).toPrecision(3));
      if (v >= x && (!whole || Number.isInteger(v / 2))) return v;
    }
  }
  return 20 * p;
}

/**
 * The value of each bucket for a metric.
 * @param {Bucket[]} series
 * @param {string} [metric]
 */
export function seriesValues(series, metric) {
  return (Array.isArray(series) ? series : []).map((b) => (b.future ? null : metricValue(b, metric)));
}

/**
 * Bar heights in percent of the scale top. null for a null value.
 * @param {(number | null)[]} values
 * @param {number} top
 */
export function barHeights(values, top) {
  return values.map((v) => (v == null ? null : top > 0 ? Math.min(100, Math.max(0, (v / top) * 100)) : 0));
}

/**
 * The two grid lines: the top of the scale and the half.
 * @param {number} top
 * @param {string} [metric]
 */
export function gridLines(top, metric) {
  return [
    { at: 0, label: formatMetric(top, metric) },
    { at: 50, label: formatMetric(top / 2, metric) },
  ];
}

/**
 * One label per bar: {text, end}. The last one is "Today" or "This month".
 * @param {Bucket[]} series
 * @param {string | undefined} rangeId
 * @param {AxisOptions} [options]
 */
export function axisLabels(series, rangeId, { kind, zone, timeZone } = {}) {
  const list = Array.isArray(series) ? series : [];
  const n = list.length;
  const k = kind ?? seriesKind(/** @type {string} */ (rangeId));
  if (k === "hour") {
    // Without a zone or kind, a preset keeps its plain UTC labels.
    const legacy = zone === undefined && kind === undefined;
    return list.map((b, i) => ({
      text: legacy && i === 0 ? "00:00 UTC" : i % 6 === 0 ? hourLabel(b.hour, zone ?? "utc", { timeZone }) : "",
      end: false,
    }));
  }
  if (k === "minute") {
    return list.map((_, i) =>
      i === n - 1 ? { text: "Now", end: true } : { text: i <= 20 && i % 10 === 0 ? `-${30 - i} min` : "", end: false },
    );
  }
  if (rangeId === "custom") {
    const step = k === "month" ? 1 : n <= 7 ? 1 : 7;
    const fmt = k === "month" ? shortMonth : shortDate;
    return list.map((b, i) => ({
      text: i % step === 0 ? fmt.format(new Date(Number(b.start) * DAY_MS)) : "",
      end: false,
    }));
  }
  if (rangeId === "note") {
    return list.map((b, i) => ({
      text: i % 7 === 0 ? shortDate.format(new Date(Number(b.start) * DAY_MS)) : "",
      end: false,
    }));
  }
  const monthly = k === "month";
  return list.map((b, i) => {
    const date = new Date(Number(b.start) * DAY_MS);
    if (i === n - 1) return { text: monthly ? "This month" : "Today", end: true };
    if (monthly) return { text: shortMonth.format(date), end: false };
    if (rangeId === "7d") return { text: shortWeekday.format(date), end: false };
    return { text: i % 7 === 0 && i < n - 3 ? shortDate.format(date) : "", end: false };
  });
}

/**
 * @param {string} metricUnit
 * @param {string | undefined} rangeId
 * @param {string} [kind]
 */
export function chartLabel(metricUnit, rangeId, kind) {
  kind = kind ?? seriesKind(/** @type {string} */ (rangeId));
  const unit = kind === "month" ? "month" : kind === "hour" ? "hour" : kind === "minute" ? "minute" : "day";
  return `${metricUnit} for each ${unit}${kind === "hour" ? " (UTC)" : ""}. Use the arrow keys to read ${unit === "hour" ? "an" : "a"} ${unit}.`;
}

/**
 * Bar index under a pointer x, or null outside the bar area.
 * @param {number} x
 * @param {number} left
 * @param {number} width
 * @param {number} pad
 * @param {number} n
 */
export function indexFromX(x, left, width, pad, n) {
  const area = width - pad;
  if (!(n > 0) || !(area > 0)) return null;
  const i = Math.floor(((x - left - pad) / area) * n);
  return i >= 0 && i < n ? i : null;
}

/**
 * The bar after a step. From null, -1 goes to the last bar and +1 to the first.
 * @param {number | null} current
 * @param {number} delta
 * @param {number} n
 */
export function stepIndex(current, delta, n) {
  if (!(n > 0)) return null;
  if (current == null) return delta < 0 ? n - 1 : 0;
  return Math.min(n - 1, Math.max(0, current + delta));
}

/**
 * A plain-text sentence for one bucket, for a screen reader: "Monday, Dec 1: 42 visitors."
 * @param {Partial<Bucket> | null | undefined} bucket
 * @param {string | undefined} metric
 * @param {string | undefined} rangeId
 */
export function barText(bucket, metric, rangeId) {
  const b = bucket ?? {};
  /** @param {number} n */
  const pad = (n) => String(n).padStart(2, "0");
  let when;
  if (b.hour != null) {
    const h = ((Number(b.hour) % 24) + 24) % 24;
    when = `${pad(h)}:00 to ${pad((h + 1) % 24)}:00 UTC`;
  } else if (b.minute != null) {
    when = `${b.label} UTC`;
  } else {
    const date = new Date(Number(b.start) * DAY_MS);
    when = rangeId === "12m" ? longMonth.format(date) : longDate.format(date);
  }
  const v = b.future ? null : metricValue(b, metric);
  const value = v == null ? "no data" : `${formatMetric(v, metric)} ${unitOf(v, metric)}`;
  return `${when}: ${value}.`;
}

/** @type {Record<string, string | undefined> & { visitors: string }} */
const UNITS = {
  visitors: "Visitors",
  views: "Page views",
  sessions: "Sessions",
  "views-per-session": "Views per session",
  "bounce-rate": "Bounce rate",
};

const SPIKE_NOTE = "Marked bars are well above the usual for their weekday.";

/**
 * @param {HTMLElement} plotEl
 * @param {HTMLElement | null} axisEl
 * @param {{ onScrub?: (index: number | null) => void }} [options]
 * @returns {Chart}
 */
export function mountChart(plotEl, axisEl, { onScrub } = {}) {
  const doc = plotEl.ownerDocument ?? globalThis.document;
  /**
   * @template {keyof HTMLElementTagNameMap} Tag
   * @param {Tag} tag
   * @param {string} cls
   */
  const make = (tag, cls) => {
    const el = doc.createElement(tag);
    el.className = cls;
    return el;
  };
  plotEl.className = [plotEl.className, "plot-chart"].filter(Boolean).join(" ");
  if (axisEl) axisEl.className = [axisEl.className, "plot-axis"].filter(Boolean).join(" ");
  plotEl.setAttribute("tabindex", "0");
  plotEl.setAttribute("role", "img");

  const grids = [0, 50].map((at) => {
    const line = make("div", "plot-grid");
    line.style.top = `${at}%`;
    const label = make("span", "plot-grid-label");
    line.appendChild(label);
    plotEl.appendChild(line);
    return label;
  });
  const barsEl = make("div", "plot-bars");
  plotEl.appendChild(barsEl);

  const live = make("p", "visually-hidden");
  live.setAttribute("aria-live", "polite");
  const parent = plotEl.parentNode;
  if (parent && typeof parent.insertBefore === "function") parent.insertBefore(live, plotEl.nextSibling ?? null);

  /** @type {HTMLDivElement[]} */
  let bars = [];
  /** @type {number | null} */
  let at = null;
  /** @type {Bucket[]} */
  let current = [];
  /** @type {Pick<ChartOptions, "metric" | "rangeId">} */
  let currentOpts = {};

  function paint() {
    plotEl.classList.toggle("plot-chart--scrub", at != null);
    bars.forEach((b, j) => {
      b.classList.toggle("plot-bar--on", j === at);
    });
  }
  /** @type {Chart["scrub"]} */
  function scrub(i, announce = false) {
    const next =
      Number.isInteger(i) && /** @type {number} */ (i) >= 0 && /** @type {number} */ (i) < bars.length ? i : null;
    if (announce && next != null) live.textContent = barText(current[next], currentOpts.metric, currentOpts.rangeId);
    if (next === at) return;
    at = next;
    if (at == null) live.textContent = "";
    paint();
    if (onScrub) onScrub(at);
  }

  /** @type {Chart["update"]} */
  function update(series, { metric, rangeId, kind, zone, timeZone, spikes } = {}) {
    const list = Array.isArray(series) ? series : [];
    current = list;
    currentOpts = { metric, rangeId };
    const values = seriesValues(list, metric);
    const max = Math.max(0, ...values.filter((v) => v != null));
    const whole = metric !== "views-per-session" && metric !== "bounce-rate";
    const top = metric === "bounce-rate" ? Math.min(1, niceMax(max, false)) : niceMax(max, whole);
    if (bars.length !== list.length) {
      bars = list.map(() => make("div", "plot-bar"));
      barsEl.replaceChildren(...bars);
    }
    barHeights(values, top).forEach((h, i) => {
      bars[i].classList.toggle("plot-bar--none", h == null);
      bars[i].classList.toggle("plot-bar--zero", values[i] === 0);
      bars[i].style.height = h == null ? "" : `${h}%`;
    });
    gridLines(top, metric).forEach((g, i) => {
      grids[i].textContent = g.label;
    });
    if (axisEl) {
      axisEl.replaceChildren(
        ...axisLabels(list, rangeId, { kind, zone, timeZone }).map((l) => {
          const span = make("span", l.end ? "plot-axis-label plot-axis-label--end" : "plot-axis-label");
          span.textContent = l.text;
          return span;
        }),
      );
    }
    const marks = Array.isArray(spikes) ? spikes : [];
    let anySpike = false;
    bars.forEach((b, i) => {
      const on = marks[i] === true;
      b.classList.toggle("plot-bar--spike", on);
      if (on) anySpike = true;
    });
    const label = chartLabel(UNITS[/** @type {string} */ (metric)] ?? UNITS.visitors, rangeId, kind);
    plotEl.setAttribute("aria-label", anySpike ? `${label} ${SPIKE_NOTE}` : label);
    live.textContent = "";
    if (at != null) {
      at = null;
      paint();
      if (onScrub) onScrub(null);
    } else {
      paint();
    }
  }

  function barPad() {
    const view = doc.defaultView;
    if (!view || !view.getComputedStyle) return 0;
    return parseFloat(view.getComputedStyle(barsEl).paddingLeft) || 0;
  }
  /** @param {PointerEvent} e */
  const indexAt = (e) => {
    const r = barsEl.getBoundingClientRect();
    return indexFromX(e.clientX, r.left, r.width, barPad(), bars.length);
  };
  plotEl.addEventListener("pointermove", (e) => scrub(indexAt(e)));
  plotEl.addEventListener("pointerdown", (e) => {
    const i = indexAt(e);
    // A second tap on the bar that is already read closes it.
    scrub(e.pointerType === "touch" && i != null && i === at ? null : i);
  });
  plotEl.addEventListener("pointerleave", (e) => {
    // A lifted finger fires pointerleave; the tapped bar stays read.
    if (e && e.pointerType === "touch") return;
    scrub(null);
  });
  plotEl.addEventListener("blur", () => scrub(null));
  plotEl.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") scrub(stepIndex(at, -1, bars.length), true);
    else if (e.key === "ArrowRight") scrub(stepIndex(at, 1, bars.length), true);
    else if (e.key === "Escape") scrub(null);
    else return;
    e.preventDefault();
  });

  return {
    update,
    scrub,
    step: (delta) => scrub(stepIndex(at, delta, bars.length), true),
    index: () => at,
  };
}
