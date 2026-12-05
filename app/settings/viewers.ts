// @ts-nocheck
import { escape } from "../lib/escape.js";

export function createState() {
  return { sites: [], view: null, busy: false };
}

export function viewersListHtml(viewers, busy = false) {
  if (viewers.length === 0) return "<p>No viewers yet.</p>";
  const disabled = busy ? " disabled" : "";
  const rows = viewers
    .map((principal) => {
      const p = escape(principal);
      return `<tr><td><code>${p}</code></td><td><button type="button" class="button button--danger button--sm" data-action="remove" data-principal="${p}"${disabled}>Remove</button></td></tr>`;
    })
    .join("");
  return `<div class="table-wrap"><table class="table"><tbody>${rows}</tbody></table></div>`;
}

export function viewersBodyHtml({ sites, view, busy }) {
  const help =
    "<p>Viewers can read a site's stats but cannot change settings. They open the site's dashboard at /site/?id=&lt;site-id&gt;.</p>";
  if (!view) return `${help}<p>No sites yet.</p>`;

  const options = sites
    .map(({ id }) => {
      const label = escape(id);
      return `<option value="${label}"${id === view.site ? " selected" : ""}>${label}</option>`;
    })
    .join("");
  const { loading, error, viewers } = view.list;
  const disabled = busy || loading ? " disabled" : "";
  let listHtml: string;
  if (loading) {
    listHtml = '<p role="status">Loading viewers...</p>';
  } else if (error) {
    listHtml = `<p class="settings__error" role="alert">${escape(error)}</p>
<button type="button" class="button button--secondary" data-action="retry"${disabled}>Retry</button>`;
  } else {
    listHtml = viewersListHtml(viewers, busy);
  }

  return `${help}
<div class="field">
  <div class="field">
    <label class="field__label" for="viewer-site">Site</label>
    <select class="select" id="viewer-site">${options}</select>
  </div>
  <div>${listHtml}</div>
</div>
<form class="settings__form">
  <div class="field">
    <label class="field__label" for="viewer-input">Principal</label>
    <input class="input" id="viewer-input" type="text" autocomplete="off" spellcheck="false" value="${escape(view.input)}"${busy ? " readonly" : ""}>
  </div>
  <div class="settings__actions"><button type="submit" class="button button--primary"${disabled}>Add</button></div>
</form>
<p class="settings__error" role="alert">${escape(view.formError)}</p>`;
}

export async function loadViewers(ctx, state, render = () => {}) {
  const view = state.view;
  const list = { loading: true, error: "", viewers: [] };
  view.list = list;
  render();
  try {
    list.viewers = await ctx.client.listViewers(view.site);
  } catch (error) {
    list.error = error.message;
  }
  list.loading = false;
  // Switching sites or reloading replaces the active list while this request runs.
  if (state.view?.list === list) render();
}

export function selectSite(ctx, state, site, render = () => {}) {
  if (site === (state.view?.site ?? null)) return render();
  state.view =
    site === null
      ? null
      : {
          site,
          list: null,
          formError: "",
          input: "",
        };
  return state.view ? loadViewers(ctx, state, render) : render();
}

export function updateSites(ctx, state, sites, render = () => {}) {
  state.sites = sites;
  const site = sites.find(({ id }) => id === state.view?.site) ?? sites[0];
  return selectSite(ctx, state, site?.id ?? null, render);
}

async function changeViewer(ctx, state, action, principal, render) {
  const view = state.view;
  state.busy = true;
  view.formError = "";
  render();
  try {
    await ctx.client[action](view.site, principal);
  } catch (error) {
    view.formError = error.message;
    state.busy = false;
    render();
    return;
  }
  state.busy = false;
  if (action === "addViewer") view.input = "";
  if (state.view?.site === view.site) {
    await loadViewers(ctx, state, render);
  } else {
    render();
  }
}

export function addViewer(ctx, state, text, render = () => {}) {
  state.view.input = text;
  const principal = text.trim();
  if (!principal) {
    state.view.formError = "Enter a principal.";
    return render();
  }
  return changeViewer(ctx, state, "addViewer", principal, render);
}

export function removeViewer(ctx, state, principal, render = () => {}) {
  return changeViewer(ctx, state, "removeViewer", principal, render);
}

export function mount(root, ctx) {
  const state = createState();
  root.innerHTML = '<h2 class="settings__heading">Viewers</h2><div class="card"><div class="card__body"></div></div>';
  const body = root.querySelector(".card__body");
  const render = () => {
    if (!body.isConnected) return;
    const focused = root.ownerDocument.activeElement?.id;
    body.innerHTML = viewersBodyHtml(state);
    if (focused === "viewer-site" || focused === "viewer-input") {
      body.querySelector(`#${focused}`)?.focus();
    }
  };

  body.addEventListener("change", (event) => {
    if (event.target.id === "viewer-site") selectSite(ctx, state, event.target.value, render);
  });
  body.addEventListener("input", (event) => {
    if (event.target.id === "viewer-input") state.view.input = event.target.value;
  });
  body.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!state.busy && !state.view.list.loading) {
      addViewer(ctx, state, event.target.querySelector("#viewer-input").value, render);
    }
  });
  body.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button || button.disabled) return;
    if (button.dataset.action === "retry") loadViewers(ctx, state, render);
    if (button.dataset.action === "remove") removeViewer(ctx, state, button.dataset.principal, render);
  });
  ctx.onSites((sites) => updateSites(ctx, state, sites, render));
  updateSites(ctx, state, ctx.sites(), render);
}
