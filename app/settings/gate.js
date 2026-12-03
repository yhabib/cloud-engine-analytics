import { renderNotOwner } from "../dashboard/onboarding.js";
import { escape } from "../../landing/dashboard/chart.js";

// Inner HTML of #gate for the given controller state.
export function gateHtml(state) {
  if (state.notOwner) return renderNotOwner(state.notOwner);
  if (!state.gate) return "";
  let html = `<p>${escape(state.gate)}</p>`;
  if (state.retry) {
    html += '<button type="button" class="button button--secondary" data-action="retry">Retry</button>';
  }
  if (state.signIn) {
    html += `<button type="button" class="button button--primary" data-action="sign-in"${state.busy ? " disabled" : ""}>Sign in</button>`;
  }
  return html;
}
