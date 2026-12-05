import type { ControllerState, Section } from "./types.ts";
import { carryCanister } from "@cloud-engine-analytics/shared/ui/shell.ts";
import { createClient, createAuth } from "@cloud-engine-analytics/shared/api.js";
import { setHtml } from "@cloud-engine-analytics/shared/ui/html.ts";
import { gateMarkup as gateHtml } from "./gate.ts";
import { createController } from "./controller.ts";
import { resolveCanisterId, readCanisterEnv } from "../lib/canister-id.js";
import { mount as mountSites } from "./sites.ts";
import { mount as mountViewers } from "./viewers.ts";
import { mount as mountOwners } from "./owners.ts";

function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`settings page: missing element #${id}`);
  return el;
}
const gate = $("gate");
const authElement = $("auth-button");
if (!(authElement instanceof HTMLButtonElement)) throw new Error("settings page: #auth-button is not a button");
const authButton: HTMLButtonElement = authElement;
const principal = $("principal");
const message = $("message");
let signedIn = false;

carryCanister(document, window.location.search);

const meta = document.querySelector<HTMLMetaElement>('meta[name="analytics-canister-id"]');
const built = meta?.content ?? "";
const canisterId = resolveCanisterId({ search: window.location.search, built, env: readCanisterEnv() });

function render(state: ControllerState): void {
  setHtml(gate, gateHtml(state));
  signedIn = state.signedIn;
  principal.textContent = state.principal ?? "";
  authButton.textContent = signedIn ? "Sign out" : "Sign in";
  authButton.disabled = state.busy;
  message.textContent = state.message;
}

const sections: Section[] = [
  { root: $("sites-section"), mount: mountSites },
  { root: $("viewers-section"), mount: mountViewers },
  { root: $("owners-section"), mount: mountOwners },
];

const controller = createController({
  createClient,
  createAuth,
  canisterId,
  sections,
  render,
});

authButton.addEventListener("click", () => (signedIn ? controller.signOut() : controller.signIn()));
gate.addEventListener("click", (e) => {
  const target = e.target;
  if (!(target instanceof Element)) return;
  if (target.closest('[data-action="retry"]')) controller.retry();
  else if (target.closest('[data-action="sign-in"]')) controller.signIn();
});

controller.start();
