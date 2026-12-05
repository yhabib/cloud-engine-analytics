import { html, setHtml, type Html } from "@cloud-engine-analytics/shared/ui/html.ts";
import type { SectionContext } from "./types.ts";

export interface OwnersState {
  owners: string[] | null;
  loading: boolean;
  error: string;
  busy: boolean;
  confirming: string | null;
  formError: string;
  input: string;
}

export function createState(): OwnersState {
  return { owners: null, loading: true, error: "", busy: false, confirming: null, formError: "", input: "" };
}

function msg(e: unknown): string {
  if (e && typeof e === "object" && "message" in e && typeof e.message === "string" && e.message) {
    return e.message;
  }
  return String(e);
}

function isInputTarget(target: EventTarget | null): target is HTMLInputElement {
  if (typeof HTMLInputElement !== "undefined") return target instanceof HTMLInputElement;
  return (
    target !== null &&
    typeof target === "object" &&
    "id" in target &&
    "value" in target &&
    typeof target.value === "string"
  );
}

export function ownersListHtml(owners: string[], principal: string | null, state: Partial<OwnersState> = {}): Html {
  const only = owners.length <= 1;
  const rows = owners.map((p) => {
    const you = p === principal;
    const confirming = state.confirming === p;
    const label = confirming ? (you ? "Remove yourself" : "Confirm remove") : "Remove";
    const action = confirming ? "confirm" : "remove";
    const disabled = only || state.busy ? html` disabled` : "";
    return html`<tr><td><code>${p}</code>${you ? " (you)" : ""}</td><td><button type="button" class="button button--danger button--sm" data-action="${action}" data-principal="${p}"${disabled}>${label}</button></td></tr>`;
  });
  return html`<div class="table-wrap"><table class="table"><tbody>${rows}</tbody></table></div>`;
}

export function ownersHtml(state: OwnersState, principal: string | null): Html {
  let body: Html;
  if (state.error) {
    body = html`<p class="settings__error">${state.error}</p><button type="button" class="button button--secondary" data-action="retry">Retry</button>`;
  } else if (state.loading || !state.owners) {
    body = html`<p>Loading owners...</p>`;
  } else {
    body = ownersListHtml(state.owners, principal, state);
  }
  const dis = state.busy ? html` disabled` : "";
  return html`<h2 class="settings__heading">Owners</h2><div class="card"><div class="card__body">${body}<form class="settings__form" data-form="add"><div class="field"><label class="field__label" for="owner-input">Principal</label><input class="input" id="owner-input" type="text" autocomplete="off" value="${state.input}"></div>${state.formError ? html`<p class="settings__error">${state.formError}</p>` : ""}<div class="settings__actions"><button type="submit" class="button button--primary"${dis}>Add</button></div></form></div></div>`;
}

export async function loadOwners(
  ctx: SectionContext,
  state: OwnersState,
  render: () => void = () => {},
): Promise<void> {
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

export async function addOwner(
  ctx: SectionContext,
  state: OwnersState,
  text: string | null | undefined,
  render: () => void = () => {},
): Promise<boolean> {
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

export async function removeOwner(
  ctx: SectionContext,
  state: OwnersState,
  principal: string,
  render: () => void = () => {},
): Promise<boolean> {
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

export function mount(root: HTMLElement, ctx: SectionContext): void {
  const state = createState();
  // Listeners live on a wrapper inside root, so the shell's replaceChildren()
  // drops them together with the wrapper.
  const wrap = root.ownerDocument.createElement("div");
  root.appendChild(wrap);
  const render = () => {
    if (wrap.isConnected === false) return;
    const doc = wrap.ownerDocument;
    const hadFocus = doc && doc.activeElement && doc.activeElement.id === "owner-input";
    setHtml(wrap, ownersHtml(state, ctx.principal));
    if (hadFocus) {
      const input = wrap.querySelector("#owner-input");
      if (typeof HTMLElement !== "undefined" && input instanceof HTMLElement) input.focus();
    }
  };
  wrap.addEventListener("input", (e) => {
    if (isInputTarget(e.target) && e.target.id === "owner-input") state.input = e.target.value;
  });
  wrap.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!state.busy) addOwner(ctx, state, state.input, render);
  });
  wrap.addEventListener("click", (e) => {
    if (!(e.target instanceof Element)) return;
    const btn = e.target.closest("button[data-action]");
    if (!(btn instanceof HTMLButtonElement) || btn.disabled || state.busy) return;
    const { action, principal } = btn.dataset;
    if (action === "retry") loadOwners(ctx, state, render);
    else if (action === "remove" && principal) {
      state.confirming = principal;
      render();
    } else if (action === "confirm" && principal) {
      removeOwner(ctx, state, principal, render);
    }
  });
  loadOwners(ctx, state, render);
}
