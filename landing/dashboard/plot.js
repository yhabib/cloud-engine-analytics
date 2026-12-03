// The dashboard bar chart with scrub. Pure helpers first, then mountChart.
import { metricValue, formatMetric } from "./metrics.js";

const DAY_MS = 86400000;
const shortWeekday = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const shortMonth = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });

/** Top of the scale: 1, 2, 2.5 or 5 x a power of ten, times 2. 1 when max is 0. */
export function niceMax(max) {
  const m = Number(max);
  if (!(m > 0)) return 1;
  const p = 10 ** Math.floor(Math.log10(m));
  for (const s of [1, 2, 2.5, 5, 10]) if (s * p * 2 >= m) return s * p * 2;
  return 20 * p;
}

/** The value of each bucket for a metric. */
export function seriesValues(series, metric) {
  return (Array.isArray(series) ? series : []).map((b) => metricValue(b, metric));
}

/** Bar heights in percent of the scale top. null for a null value. */
export function barHeights(values, top) {
  return values.map((v) => (v == null ? null : top > 0 ? Math.min(100, Math.max(0, (v / top) * 100)) : 0));
}

/** Where the period before sits on each bar: null, or {at: percent of top, over: higher than the bar}. */
export function markerSpots(values, priorValues, top) {
  return priorValues.map((p, i) => {
    if (p == null) return null;
    const at = top > 0 ? Math.min(100, Math.max(0, (p / top) * 100)) : 0;
    return { at, over: typeof values[i] === "number" && p > values[i] };
  });
}

/** The two grid lines: the top of the scale and the half. */
export function gridLines(top, metric) {
  return [
    { at: 0, label: formatMetric(top, metric) },
    { at: 50, label: formatMetric(top / 2, metric) },
  ];
}

/** One label per bar: {text, end}. The last one is "Today" or "This month". */
export function axisLabels(series, rangeId) {
  const list = Array.isArray(series) ? series : [];
  const n = list.length;
  const monthly = rangeId === "12m";
  return list.map((b, i) => {
    const date = new Date(Number(b.start) * DAY_MS);
    if (i === n - 1) return { text: monthly ? "This month" : "Today", end: true };
    if (monthly) return { text: shortMonth.format(date), end: false };
    if (rangeId === "7d") return { text: shortWeekday.format(date), end: false };
    return { text: i % 7 === 0 && i < n - 3 ? shortDate.format(date) : "", end: false };
  });
}

export function chartLabel(metricUnit, rangeId) {
  const unit = rangeId === "12m" ? "month" : "day";
  return `${metricUnit} for each ${unit}. Use the arrow keys to read a ${unit}.`;
}

/** Bar index under a pointer x, or null outside the bar area. */
export function indexFromX(x, left, width, pad, n) {
  const area = width - pad;
  if (!(n > 0) || !(area > 0)) return null;
  const i = Math.floor(((x - left - pad) / area) * n);
  return i >= 0 && i < n ? i : null;
}

/** The bar after a step. From null, -1 goes to the last bar and +1 to the first. */
export function stepIndex(current, delta, n) {
  if (!(n > 0)) return null;
  if (current == null) return delta < 0 ? n - 1 : 0;
  return Math.min(n - 1, Math.max(0, current + delta));
}

const UNITS = { visitors: "Visitors", views: "Page views", sessions: "Sessions", "views-per-session": "Views per session", "bounce-rate": "Bounce rate" };

export function mountChart(plotEl, axisEl, { onScrub } = {}) {
  const doc = plotEl.ownerDocument ?? globalThis.document;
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
  const marksEl = make("div", "plot-marks");
  plotEl.appendChild(marksEl);

  let bars = [];
  let marks = [];
  let at = null;

  function paint() {
    plotEl.classList.toggle("plot-chart--scrub", at != null);
    bars.forEach((b, j) => b.classList.toggle("plot-bar--on", j === at));
    marks.forEach((m, j) => m.classList.toggle("plot-mark--on", j === at));
  }
  function scrub(i) {
    const next = Number.isInteger(i) && i >= 0 && i < bars.length ? i : null;
    if (next === at) return;
    at = next;
    paint();
    if (onScrub) onScrub(at);
  }

  function update(series, { metric, rangeId, prior } = {}) {
    const list = Array.isArray(series) ? series : [];
    const values = seriesValues(list, metric);
    const priorValues = Array.isArray(prior)
      ? list.map((_, i) => (prior[i] == null ? null : metricValue(prior[i], metric)))
      : null;
    const nums = [...values, ...(priorValues ?? [])].filter((v) => v != null);
    const niceTop = niceMax(Math.max(0, ...nums));
    const top = metric === "bounce-rate" ? Math.min(1, niceTop) : niceTop;
    if (bars.length !== list.length) {
      bars = list.map(() => make("div", "plot-bar"));
      barsEl.replaceChildren(...bars);
    }
    barHeights(values, top).forEach((h, i) => {
      bars[i].classList.toggle("plot-bar--none", h == null);
      bars[i].style.height = h == null ? "" : `${h}%`;
    });
    if (marks.length !== list.length) {
      const slots = list.map(() => {
        const slot = make("div", "plot-mark-slot");
        slot.appendChild(make("i", "plot-mark"));
        return slot;
      });
      marks = slots.map((slot) => slot.children[0]);
      marksEl.replaceChildren(...slots);
    }
    const spots = priorValues ? markerSpots(values, priorValues, top) : [];
    marks.forEach((m, i) => {
      const spot = spots[i] ?? null;
      m.hidden = spot == null;
      if (spot) m.style.bottom = `${spot.at}%`;
      m.classList.toggle("plot-mark--over", !!spot && spot.over);
    });
    gridLines(top, metric).forEach((g, i) => {
      grids[i].textContent = g.label;
    });
    if (axisEl) {
      axisEl.replaceChildren(
        ...axisLabels(list, rangeId).map((l) => {
          const span = make("span", l.end ? "plot-axis-label plot-axis-label--end" : "plot-axis-label");
          span.textContent = l.text;
          return span;
        }),
      );
    }
    plotEl.setAttribute("aria-label", chartLabel(UNITS[metric] ?? UNITS.visitors, rangeId));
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
  plotEl.addEventListener("pointermove", (e) => {
    const r = barsEl.getBoundingClientRect();
    scrub(indexFromX(e.clientX, r.left, r.width, barPad(), bars.length));
  });
  plotEl.addEventListener("pointerleave", () => scrub(null));
  plotEl.addEventListener("blur", () => scrub(null));
  plotEl.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") scrub(stepIndex(at, -1, bars.length));
    else if (e.key === "ArrowRight") scrub(stepIndex(at, 1, bars.length));
    else if (e.key === "Escape") scrub(null);
    else return;
    e.preventDefault();
  });

  return {
    update,
    scrub,
    step: (delta) => scrub(stepIndex(at, delta, bars.length)),
    index: () => at,
  };
}
