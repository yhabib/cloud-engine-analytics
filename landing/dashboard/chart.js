// Plain SVG charts. Pure functions that return markup strings; no DOM, no dependencies.
// Colours and fonts come from CSS through the class names used here.

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escape(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => ENTITIES[c]);
}

const METRIC_NAMES = { views: "views", sessions: "sessions", visitors: "visitors" };

/** Smallest 1, 2 or 5 x 10^n that is >= max (1 for max <= 1). */
function niceMax(max) {
  if (!(max > 1)) return 1;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 5, 10]) {
    if (m * pow >= max) return m * pow;
  }
  return 10 * pow;
}

/** Number of grid intervals, giving 3 to 5 grid lines including zero. */
function divisions(nice) {
  const lead = nice / 10 ** Math.floor(Math.log10(nice));
  return lead === 2 && nice >= 20 ? 4 : 2;
}

function num(n) {
  return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function coord(n) {
  return String(Math.round(n * 100) / 100);
}

export function lineChart(
  buckets,
  { metrics = ["views", "sessions", "visitors"], width = 640, height = 240, title = "" } = {},
) {
  const data = Array.isArray(buckets) ? buckets : [];
  const left = 44;
  const right = 16;
  const top = 12;
  const bottom = 30;
  const plotW = width - left - right;
  const plotH = height - top - bottom;
  const n = data.length;

  let max = 0;
  for (const b of data) for (const m of metrics) max = Math.max(max, Number(b[m]) || 0);
  const nice = niceMax(max);
  const divs = divisions(nice);

  const x = (i) => (n === 1 ? left + plotW / 2 : left + (plotW * i) / (n - 1));
  const y = (v) => top + plotH - (plotH * v) / nice;

  const parts = [];
  if (title) parts.push(`<title>${escape(title)}</title>`);

  for (let i = 0; i <= divs; i++) {
    const v = (nice * i) / divs;
    const gy = coord(y(v));
    parts.push(`<line class="chart__grid" x1="${left}" x2="${width - right}" y1="${gy}" y2="${gy}"/>`);
    parts.push(
      `<text class="chart__label chart__label--y" x="${left - 6}" y="${gy}" text-anchor="end" dominant-baseline="middle">${escape(num(v))}</text>`,
    );
  }
  const baseY = coord(top + plotH);
  parts.push(`<line class="chart__axis" x1="${left}" x2="${width - right}" y1="${baseY}" y2="${baseY}"/>`);

  if (n > 0) {
    const slots = Math.max(2, Math.min(n, Math.floor(plotW / 100)));
    const shown = new Set();
    if (n === 1) shown.add(0);
    else for (let i = 0; i < slots; i++) shown.add(Math.round((i * (n - 1)) / (slots - 1)));
    for (const i of shown) {
      const anchor = n === 1 ? "middle" : i === 0 ? "start" : i === n - 1 ? "end" : "middle";
      parts.push(
        `<text class="chart__label chart__label--x" x="${coord(x(i))}" y="${height - 8}" text-anchor="${anchor}">${escape(data[i].label)}</text>`,
      );
    }
  }

  if (n > 0) {
    for (const m of metrics) {
      const cls = escape(String(m).replace(/[^a-z0-9_-]/gi, ""));
      const pts = data.map((b, i) => [x(i), y(Number(b[m]) || 0)]);
      const d =
        n === 1
          ? `M${coord(pts[0][0] - 8)} ${coord(pts[0][1])}H${coord(pts[0][0] + 8)}`
          : pts.map((p, i) => `${i ? "L" : "M"}${coord(p[0])} ${coord(p[1])}`).join("");
      parts.push(`<path class="chart__line chart__line--${cls}" d="${d}" fill="none"/>`);
    }
    for (let i = 0; i < n; i++) {
      const b = data[i];
      const text = `${b.label}: ${metrics.map((m) => `${METRIC_NAMES[m] ?? m} ${num(Number(b[m]) || 0)}`).join(", ")}`;
      parts.push(
        `<circle class="chart__point" cx="${coord(x(i))}" cy="${coord(y(Number(b[metrics[0]]) || 0))}" r="3"><title>${escape(text)}</title></circle>`,
      );
    }
  }

  const summary =
    (title ? `${title}. ` : "") +
    (n === 0
      ? "No data."
      : `${metrics.join(", ")} from ${data[0].label} to ${data[n - 1].label}, maximum ${num(max)}.`);

  return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escape(summary)}">${parts.join("")}</svg>`;
}

export function bar(value, max) {
  const v = Number(value);
  const m = Number(max);
  let w = m > 0 && Number.isFinite(v) ? (100 * v) / m : 0;
  w = Math.min(100, Math.max(0, w));
  return `<svg class="chart__bar" viewBox="0 0 100 8" aria-hidden="true"><rect class="chart__bar-fill" x="0" y="0" width="${coord(w)}" height="8"/></svg>`;
}
