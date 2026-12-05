// @ts-nocheck
import { carryCanister } from "../ui/shell.js";
import { createClient, createAuth } from "../dashboard/api.js";
import { setHtml } from "../ui/html.js";
import { gateMarkup as gateHtml } from "./gate.ts";
import { createController } from "./controller.ts";
import { resolveCanisterId, readCanisterEnv } from "../dashboard/canister-id.js";
import { mount as mountSites } from "./sites.ts";
import { mount as mountViewers } from "./viewers.ts";
import { mount as mountOwners } from "./owners.ts";

const $ = (id) => document.getElementById(id);
const gate = $("gate");
const authButton = $("auth-button");
const principal = $("principal");
const message = $("message");
let signedIn = false;

carryCanister(document, window.location.search);

const built = document.querySelector('meta[name="analytics-canister-id"]')?.content ?? "";
const canisterId = resolveCanisterId({ search: window.location.search, built, env: readCanisterEnv() });

function render(state) {
  setHtml(gate, gateHtml(state));
  signedIn = state.signedIn;
  principal.textContent = state.principal ?? "";
  authButton.textContent = signedIn ? "Sign out" : "Sign in";
  authButton.disabled = state.busy;
  message.textContent = state.message;
}

const controller = createController({
  createClient,
  createAuth,
  canisterId,
  sections: [
    { root: $("sites-section"), mount: mountSites },
    { root: $("viewers-section"), mount: mountViewers },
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
