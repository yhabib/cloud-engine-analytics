// Live preview HTML for the landing page. Pure functions that return strings; no DOM access.
import { escape, lineChart } from "../dashboard/chart.js";
import { buckets, formatNumber } from "../dashboard/range.js";

const n = (v) => escape(formatNumber(Number(v) || 0));

const tile = (label, value) =>
  `<div class="dashboard__tile"><p class="dashboard__tile-label">${escape(label)}</p><p class="dashboard__tile-value">${n(value)}</p></div>`;

const legendItem = (metric, label) =>
  `<li class="dashboard__legend-item"><svg class="dashboard__legend-swatch" viewBox="0 0 24 8" aria-hidden="true"><path class="chart__line chart__line--${metric}" d="M0 4H24"/></svg>${label}</li>`;

export function renderPreview(stats, { canisterId = "", site = "" } = {}) {
  const s = stats ?? {};
  const total = s.total ?? {};
  const series = buckets(s.days ?? [], "30d", s.from, s.to);
  const href = `/dashboard.html?canister=${encodeURIComponent(canisterId)}&site=${encodeURIComponent(site)}`;
  return (
    `<div class="preview__head"><p class="preview__caption">This page, last 30 days</p><a class="preview__link" href="${escape(href)}">Open the dashboard</a></div>` +
    `<div class="dashboard__tiles">${tile("Page views", total.views)}${tile("Sessions", total.sessions)}${tile("Visitors", total.visitors)}</div>` +
    `${lineChart(series, { title: "Last 30 days" })}` +
    `<ul class="dashboard__legend">${legendItem("views", "Page views")}${legendItem("sessions", "Sessions")}${legendItem("visitors", "Visitors")}</ul>`
  );
}

export function renderPreviewLoading() {
  return `<p class="preview__message" role="status">Loading the live stats…</p>`;
}

export function renderPreviewUnavailable() {
  return `<p class="preview__message">The live stats are not available right now.</p>`;
}
