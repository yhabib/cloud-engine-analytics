import { carryCanister } from "../ui/shell.js";
import { createClient, createAuth } from "../dashboard/api.js";
import { gateHtml } from "./gate.js";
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

carryCanister(document, window.location.search);

function render(state) {
  gate.innerHTML = gateHtml(state);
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
  else if (e.target.closest('[data-action="sign-in"]')) controller.signIn();
});

controller.start();
