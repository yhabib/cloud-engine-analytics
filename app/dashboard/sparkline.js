// @ts-check
import { html } from "@cloud-engine-analytics/shared/ui/html.js";

const WIDTH = 240;
const HEIGHT = 48;
const INSET = 2;

/** @param {number} n */
const round = (n) => Math.round(n * 100) / 100;

/** @param {unknown} v */
function clean(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** @param {readonly number[] | null | undefined} values */
export function renderSparkline(values) {
  const list = (Array.isArray(values) ? values : []).map(clean);
  const max = Math.max(0, ...list);
  const bottom = HEIGHT - INSET;
  /** @param {number} v */
  const y = (v) => (max === 0 ? bottom : round(bottom - (v / max) * (bottom - INSET)));

  let points;
  if (list.length <= 1) {
    const py = y(list[0] ?? 0);
    points = [
      [0, py],
      [WIDTH, py],
    ];
  } else {
    points = list.map((v, i) => [round((i * WIDTH) / (list.length - 1)), y(v)]);
  }

  const line = points.map(([px, py], i) => `${i === 0 ? "M" : "L"}${px} ${py}`).join(" ");
  const last = points[points.length - 1][0];
  const area = `${line} L${last} ${HEIGHT} L${points[0][0]} ${HEIGHT} Z`;
  return html`<svg class="sparkline" viewBox="0 0 ${WIDTH} ${HEIGHT}" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path class="sparkline__area" d="${area}"/><path class="sparkline__line" d="${line}"/></svg>`;
}
