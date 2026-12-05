// @ts-check
// The row of five metric buttons above the dashboard lists.
// Uses few DOM members so a small fake DOM is enough for tests.
import { METRICS, metricValue, formatMetric } from "./metrics.js";

export const ROW_METRICS = ["visitors", "views", "sessions", "views-per-session", "bounce-rate"];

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
    const metric = METRICS.find((m) => m.id === id);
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

  let total = {};
  let series = [];
  let at = null;

  function show() {
    const count = at == null ? total : series[at];
    for (const b of buttons) b.num.textContent = formatMetric(metricValue(count, b.id), b.id);
  }

  return {
    /** @param {{ total?: import("./types.js").Count | {}, series?: import("./types.js").Count[], metric?: string }} [options] */
    update({ total: t, series: s, metric } = {}) {
      total = t ?? {};
      series = Array.isArray(s) ? s : [];
      at = null;
      for (const b of buttons) b.btn.setAttribute("aria-pressed", b.id === metric ? "true" : "false");
      show();
    },
    scrub(i) {
      at = Number.isInteger(i) && i >= 0 && i < series.length ? i : null;
      show();
    },
  };
}
