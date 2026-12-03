import { createClient, createAuth } from "./api.js";
import { todayDay } from "./range.js";
import { createController } from "./controller.js";
import { escape } from "./chart.js";
import { carryCanister } from "../ui/shell.js";

const $ = (id) => document.getElementById(id);
const report = $("report");
const select = $("site-select");
const group = $("range-group");
const authButton = $("auth-button");
const message = $("message");
let signedIn = false;

carryCanister(document, window.location.search);

const canister = new URLSearchParams(window.location.search).get("canister")?.trim();
if (canister) $("settings-link").href = `/settings.html?canister=${encodeURIComponent(canister)}`;

function render(state) {
  report.innerHTML = state.html;
  select.innerHTML = state.sites
    .map((s) => `<option value="${escape(s)}"${s === state.site ? " selected" : ""}>${escape(s)}</option>`)
    .join("");
  $("site-field").hidden = !state.site || state.sites.length === 0;
  select.disabled = state.busy || state.sites.length === 0;
  for (const b of group.querySelectorAll("button")) {
    b.setAttribute("aria-pressed", String(b.dataset.range === state.range));
    b.disabled = state.busy;
  }
  signedIn = state.signedIn;
  authButton.textContent = signedIn ? "Sign out" : "Sign in";
  authButton.disabled = state.busy;
  message.textContent = state.message;
}

const controller = createController({
  createClient,
  createAuth,
  search: () => window.location.search,
  setSearch: (search) =>
    history.replaceState(null, "", window.location.pathname + search + window.location.hash),
  todayDay,
  render,
  trackerUrl: window.location.origin + "/tracker.js",
});

select.addEventListener("change", () => controller.selectSite(select.value));
group.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-range]");
  if (b) controller.selectRange(b.dataset.range);
});
authButton.addEventListener("click", () => (signedIn ? controller.signOut() : controller.signIn()));
report.addEventListener("click", (e) => {
  if (e.target.closest('[data-action="retry"]')) controller.retry();
  if (e.target.closest('[data-action="sign-in"]')) controller.signIn();
});

report.addEventListener("submit", (e) => {
  const form = e.target.closest('form[data-form="create-site"]');
  if (!form) return;
  e.preventDefault();
  controller.createSite(form.elements.id.value, form.elements.origins.value);
});

controller.start();
