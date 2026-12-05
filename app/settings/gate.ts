import { renderNotOwner } from "../dashboard/onboarding.js";
import { html, raw } from "@cloud-engine-analytics/shared/ui/html.js";
import type { ControllerState } from "./types.ts";

// Inner HTML of #gate for the given controller state.
export function gateHtml(state: ControllerState): string {
  return String(gateMarkup(state));
}

// Keep the trusted markup for the settings page's setHtml call.
export function gateMarkup(state: ControllerState) {
  if (state.notOwner) return renderNotOwner(state.notOwner);
  if (!state.gate) return html``;
  return html`<p>${state.gate}</p>${state.retry ? raw('<button type="button" class="button button--secondary" data-action="retry">Retry</button>') : ""}${state.signIn ? html`<button type="button" class="button button--primary" data-action="sign-in"${state.busy ? raw(" disabled") : ""}>Sign in</button>` : ""}`;
}
