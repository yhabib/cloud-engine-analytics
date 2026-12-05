// @ts-check
// Neutral states of the dashboard. Pure functions that return Html; no DOM access.
import { html } from "@cloud-engine-analytics/shared/ui/html.ts";

export function renderLoading() {
  return html`<div class="dashboard__state" aria-busy="true"><p>Loading…</p></div>`;
}

/** @param {string} message */
export function renderError(message) {
  return html`<div class="dashboard__state dashboard__state--error" role="alert"><p>${message}</p><button type="button" class="button" data-action="retry">Retry</button></div>`;
}
