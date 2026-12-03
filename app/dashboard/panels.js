// Neutral states of the dashboard. Pure functions that return strings; no DOM access.
import { escape } from "../../landing/dashboard/chart.js";

export function renderLoading() {
  return `<div class="dashboard__state" aria-busy="true" role="status"><p>Loading…</p></div>`;
}

export function renderEmpty(message) {
  return `<div class="dashboard__state"><p>${escape(message)}</p></div>`;
}

export function renderError(message) {
  return `<div class="dashboard__state dashboard__state--error" role="alert"><p>${escape(message)}</p><button type="button" class="button" data-action="retry">Retry</button></div>`;
}
