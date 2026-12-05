// @ts-check
// The row of five metric buttons above the dashboard lists.
// Uses few DOM members so a small fake DOM is enough for tests.
import { METRICS, metricValue, formatMetric } from "@cloud-engine-analytics/shared/metrics.js";

/** @typedef {import("./types.js").Count} Count */
/** @typedef {import("@cloud-engine-analytics/shared/range.js").Bucket} Bucket */

export const ROW_METRICS = ["visitors", "views", "sessions", "views-per-session", "bounce-rate"];

/** @param {string} s */
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * @param {HTMLElement} el
 * @param {{ onPick?: (metric: string) => void }} [options]
 */
export function mountMetricRow(el, { onPick } = {}) {
  const doc = el.ownerDocument ?? globalThis.document;
  el.className = [el.className, "metric-row"].filter(Boolean).join(" ");
  el.setAttribute("role", "group");
  el.setAttribute("aria-label", "Metrics");

  const buttons = ROW_METRICS.map((id) => {
    const metric = /** @type {(typeof METRICS)[number]} */ (METRICS.find((m) => m.id === id));
    const btn = doc.createElement("button");
    btn.setAttribute("type", "button");
    btn.className = "metric-btn";
    btn.setAttribute("data-metric", id);
    btn.setAttribute("aria-pressed", "false");
    const label = doc.createElement("span");
    label.className = "metric-label";
    label.textContent = capital(metric.unit);
    const num = doc.createElement("b");
    num.className = "metric-num";
    num.textContent = formatMetric(metricValue({}, id), id);
    btn.appendChild(label);
    btn.appendChild(num);
    btn.addEventListener("click", () => {
      if (onPick) onPick(id);
    });
    el.appendChild(btn);
    return { id, btn, num };
  });

  /** @type {Partial<Count>} */
  let total = {};
  /** @type {Bucket[]} */
  let series = [];
  /** @type {number | null} */
  let at = null;

  function show() {
    const count = at == null ? total : series[at];
    for (const b of buttons) b.num.textContent = formatMetric(metricValue(count, b.id), b.id);
  }

  return {
    /** @param {{ total?: Partial<Count>, series?: Bucket[], metric?: string }} [options] */
    update({ total: t, series: s, metric } = {}) {
      total = t ?? {};
      series = Array.isArray(s) ? s : [];
      at = null;
      for (const b of buttons) b.btn.setAttribute("aria-pressed", b.id === metric ? "true" : "false");
      show();
    },
    /** @param {number | null | undefined} i */
    scrub(i) {
      at =
        Number.isInteger(i) && /** @type {number} */ (i) >= 0 && /** @type {number} */ (i) < series.length
          ? /** @type {number} */ (i)
          : null;
      show();
    },
  };
}
