// Neutral states of the dashboard. Pure functions that return Html; no DOM access.
import { html } from "../ui/html.js";

export function renderLoading() {
  return html`<div class="dashboard__state" aria-busy="true"><p>Loading…</p></div>`;
}

export function renderEmpty(message) {
  return html`<div class="dashboard__state"><p>${message}</p></div>`;
}

export function renderError(message) {
  return html`<div class="dashboard__state dashboard__state--error" role="alert"><p>${message}</p><button type="button" class="button" data-action="retry">Retry</button></div>`;
}
