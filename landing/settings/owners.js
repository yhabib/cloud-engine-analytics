import { escape } from "../dashboard/chart.js";

export function createState() {
  return { owners: null, loading: true, error: "", busy: false, confirming: null, formError: "", input: "" };
}

const msg = (e) => (e && e.message) || String(e);

export function ownersListHtml(owners, principal, state = {}) {
  const only = owners.length <= 1;
  const rows = owners
    .map((p) => {
      const you = p === principal;
      const confirming = state.confirming === p;
      const label = confirming ? (you ? "Remove yourself" : "Confirm remove") : "Remove";
      const action = confirming ? "confirm" : "remove";
      const disabled = only || state.busy ? " disabled" : "";
      return `<tr><td><code>${escape(p)}</code>${you ? " (you)" : ""}</td><td><button type="button" class="button button--danger button--sm" data-action="${action}" data-principal="${escape(p)}"${disabled}>${label}</button></td></tr>`;
    })
    .join("");
  return `<div class="table-wrap"><table class="table"><tbody>${rows}</tbody></table></div>`;
}

export function ownersHtml(state, principal) {
  let body;
  if (state.error) {
    body = `<p class="settings__error">${escape(state.error)}</p><button type="button" class="button button--secondary" data-action="retry">Retry</button>`;
  } else if (state.loading || !state.owners) {
    body = "<p>Loading owners...</p>";
  } else {
    body = ownersListHtml(state.owners, principal, state);
  }
  const dis = state.busy ? " disabled" : "";
  return `<div class="card"><div class="card__header"><h2 class="card__title">Owners</h2></div><div class="card__body">${body}<form class="settings__form" data-form="add"><div class="field"><label class="field__label" for="owner-input">Principal</label><input class="input" id="owner-input" type="text" autocomplete="off" value="${escape(state.input)}"></div>${state.formError ? `<p class="settings__error">${escape(state.formError)}</p>` : ""}<div class="settings__actions"><button type="submit" class="button button--primary"${dis}>Add</button></div></form></div></div>`;
}

export async function loadOwners(ctx, state, render = () => {}) {
  state.loading = true;
  state.error = "";
  render();
  try {
    state.owners = await ctx.client.getOwners();
  } catch (e) {
    state.error = msg(e);
  }
  state.loading = false;
  render();
}

export async function addOwner(ctx, state, text, render = () => {}) {
  const principal = (text ?? "").trim();
  state.formError = "";
  if (!principal) {
    state.formError = "Enter a principal.";
    render();
    return false;
  }
  state.busy = true;
  render();
  try {
    await ctx.client.addOwner(principal);
  } catch (e) {
    state.busy = false;
    state.formError = msg(e);
    render();
    return false;
  }
  state.busy = false;
  state.input = "";
  await loadOwners(ctx, state, render);
  ctx.notify("Owner added.");
  return true;
}

export async function removeOwner(ctx, state, principal, render = () => {}) {
  state.busy = true;
  state.formError = "";
  render();
  try {
    await ctx.client.removeOwner(principal);
  } catch (e) {
    state.busy = false;
    state.confirming = null;
    state.formError = msg(e);
    render();
    return false;
  }
  state.busy = false;
  state.confirming = null;
  if (principal === ctx.principal) {
    ctx.notify("You are no longer an owner.");
    await ctx.restart();
    return true;
  }
  await loadOwners(ctx, state, render);
  ctx.notify("Owner removed.");
  return true;
}

export function mount(root, ctx) {
  const state = createState();
  // Listeners live on a wrapper inside root, so the shell's replaceChildren()
  // drops them together with the wrapper.
  const wrap = root.ownerDocument.createElement("div");
  root.appendChild(wrap);
  const render = () => {
    if (wrap.isConnected === false) return;
    const doc = wrap.ownerDocument;
    const hadFocus = doc && doc.activeElement && doc.activeElement.id === "owner-input";
    wrap.innerHTML = ownersHtml(state, ctx.principal);
    if (hadFocus) {
      const input = wrap.querySelector("#owner-input");
      if (input) input.focus();
    }
  };
  wrap.addEventListener("input", (e) => {
    if (e.target.id === "owner-input") state.input = e.target.value;
  });
  wrap.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!state.busy) addOwner(ctx, state, state.input, render);
  });
  wrap.addEventListener("click", (e) => {
    const btn = e.target.closest && e.target.closest("button[data-action]");
    if (!btn || btn.disabled || state.busy) return;
    const { action, principal } = btn.dataset;
    if (action === "retry") loadOwners(ctx, state, render);
    else if (action === "remove") {
      state.confirming = principal;
      render();
    } else if (action === "confirm") removeOwner(ctx, state, principal, render);
  });
  loadOwners(ctx, state, render);
}
