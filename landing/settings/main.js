import { createClient, createAuth } from "../dashboard/api.js";
import { renderNotOwner } from "../dashboard/onboarding.js";
import { createController } from "./controller.js";
import { mount as mountSites } from "./sites.js";
import { mount as mountSiteSettings } from "./site-settings.js";
import { mount as mountDeleteData } from "./delete-data.js";
import { mount as mountOwners } from "./owners.js";

const $ = (id) => document.getElementById(id);
const gate = $("gate");
const authButton = $("auth-button");
const principal = $("principal");
const message = $("message");
let signedIn = false;

const canister = new URLSearchParams(window.location.search).get("canister")?.trim();
if (canister) $("dashboard-link").href = `/dashboard.html?canister=${encodeURIComponent(canister)}`;

function render(state) {
  gate.replaceChildren();
  if (state.notOwner) {
    gate.innerHTML = renderNotOwner(state.notOwner);
  } else if (state.gate) {
    const p = document.createElement("p");
    p.textContent = state.gate;
    gate.append(p);
    if (state.retry) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "button button--secondary";
      b.dataset.action = "retry";
      b.textContent = "Retry";
      gate.append(b);
    }
  }
  signedIn = state.signedIn;
  principal.textContent = state.principal ?? "";
  authButton.textContent = signedIn ? "Sign out" : "Sign in";
  authButton.disabled = state.busy;
  message.textContent = state.message;
}

const controller = createController({
  createClient,
  createAuth,
  search: () => window.location.search,
  sections: [
    { root: $("sites-section"), mount: mountSites },
    { root: $("site-settings-section"), mount: mountSiteSettings },
    { root: $("delete-data-section"), mount: mountDeleteData },
    { root: $("owners-section"), mount: mountOwners },
  ],
  render,
});

authButton.addEventListener("click", () => (signedIn ? controller.signOut() : controller.signIn()));
gate.addEventListener("click", (e) => {
  if (e.target.closest('[data-action="retry"]')) controller.retry();
});

controller.start();
