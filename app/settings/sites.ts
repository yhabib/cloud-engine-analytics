// @ts-nocheck
// Settings section: list sites and do everything with them: create, edit origins, switch public, delete data, remove.
import { sitePath } from "../dashboard/routes.js";
import { copyFrom } from "../ui/copy.js";
import { html, setHtml } from "../ui/html.js";
import { menuHtml } from "../ui/menu.js";
import { isValidSiteId, parseOrigins, parsePathPatterns } from "./validate.ts";

export function shareLink(siteId, { origin = "", canister } = {}) {
  const opts = typeof canister === "string" && canister !== "" ? { canister } : undefined;
  return `${origin ?? ""}${sitePath(siteId, opts)}`;
}

/** state: { busy: Set of site ids with a running request, origin: string, canister: string | null }. */
export function renderTable(sites, state = {}) {
  if (!sites || sites.length === 0) return html`<p class="field__hint">No sites yet.</p>`;
  const busy = state.busy || new Set();
  const origin = state.origin ?? "";
  const canister = state.canister ?? null;
  const rows = sites.map((s, i) => {
    const id = s.id;
    const origins = s.origins.map((o, i) => html`${i ? html`<br>` : ""}${o}`);
    const menu = menuHtml({
      label: `Actions for ${s.id}`,
      items: [
        { action: "delete-data", text: "Delete all data", danger: true },
        { action: "remove", text: "Remove site", danger: true },
      ],
    });
    const patterns = s.pathPatterns || [];
    const patternCells = patterns.length
      ? patterns.map((p, i) => html`${i ? html`<br>` : ""}<code>${p}</code>`)
      : html`<span class="sites__none">None</span>`;
    const share = s.isPublic
      ? html`<code class="sites__link" id="share-link-${id}">${shareLink(id, { origin, canister })}</code><button type="button" class="button button--ghost button--sm" data-copy="share-link-${id}" aria-describedby="share-link-${id}">Copy</button>`
      : "";
    return html`${i ? "\n" : ""}<tr data-site="${id}">
<td><code>${id}</code></td>
<td>${origins}</td>
<td class="sites__patterns">${patternCells}</td>
<td><div class="sites__public"><input type="checkbox" role="switch" class="switch" data-public="${id}" aria-label="Public: ${id}" aria-describedby="public-hint"${s.isPublic ? html` checked` : ""}${busy.has(s.id) ? html` disabled` : ""}>${share}</div></td>
<td class="sites__actions"><button type="button" class="button button--ghost button--sm" data-edit="${id}">Edit origins</button><button type="button" class="button button--ghost button--sm" data-edit-patterns="${id}">Edit path patterns</button>${menu}</td>
</tr>`;
  });
  return html`<p class="field__hint" id="public-hint">Anyone with the link can read the stats.</p>
<div class="table-wrap"><table class="table">
<thead><tr><th>ID</th><th>Origins</th><th>Path patterns</th><th>Public</th><th></th></tr></thead>
<tbody>
${rows}
</tbody></table></div>`;
}

/** The delete button is enabled only for an exact, untrimmed match. */
export function canConfirm(typed, siteId) {
  return typeof siteId === "string" && siteId !== "" && typed === siteId;
}

export function renderEditDialog(site) {
  return html`<div class="dialog__header"><h3 class="dialog__title">Edit origins of ${site.id}</h3></div>
<div class="dialog__body">
<div class="field">
<label class="field__label" for="edit-origins-input">Origins</label>
<textarea class="input" id="edit-origins-input" rows="4">${site.origins.join("\n")}</textarea>
<span class="field__hint">One origin per line, like https://example.com</span>
</div>
<p class="settings__error" data-dialog-error role="alert"></p>
</div>
<div class="dialog__footer settings__actions">
<button type="button" class="button button--secondary" data-cancel>Cancel</button>
<button type="button" class="button button--primary" data-confirm>Save</button>
</div>`;
}

export function renderPatternsDialog(site) {
  return html`<div class="dialog__header"><h3 class="dialog__title">Path patterns of ${site.id}</h3></div>
<div class="dialog__body">
<div class="field">
<label class="field__label" for="edit-patterns-input">Path patterns</label>
<textarea class="input" id="edit-patterns-input" rows="4">${(site.pathPatterns || []).join("\n")}</textarea>
<span class="field__hint">One pattern per line, like /proposal/:id. A segment that starts with : matches any one segment, and matching paths are stored as the pattern. Applies to new page views only.</span>
</div>
<p class="settings__error" data-dialog-error role="alert"></p>
</div>
<div class="dialog__footer settings__actions">
<button type="button" class="button button--secondary" data-cancel>Cancel</button>
<button type="button" class="button button--primary" data-confirm>Save</button>
</div>`;
}

export function renderDeleteDataDialog(id) {
  return html`<div class="dialog__header"><h3 class="dialog__title">Delete all data of ${id}?</h3></div>
<div class="dialog__body">
<p>This deletes every stored day of the site's stats and cannot be undone. The site, its origins and its public setting stay.</p>
<div class="field">
<label class="field__label" for="delete-data-confirm">Type <strong>${id}</strong> to confirm</label>
<input class="input" id="delete-data-confirm" type="text" autocomplete="off" spellcheck="false" data-typed>
</div>
<p class="settings__error" data-dialog-error role="alert"></p>
</div>
<div class="dialog__footer settings__actions">
<button type="button" class="button button--secondary" data-cancel>Cancel</button>
<button type="button" class="button button--danger" data-confirm disabled>Delete all data</button>
</div>`;
}

export function renderDialogContent(id) {
  return html`<div class="dialog__header"><h3 class="dialog__title">Remove site ${id}?</h3></div>
<div class="dialog__body">
<p>This also deletes all data of this site. This cannot be undone.</p>
<div class="field">
<label class="field__label" for="remove-site-confirm">Type <strong>${id}</strong> to confirm</label>
<input class="input" id="remove-site-confirm" type="text" autocomplete="off" spellcheck="false" data-typed>
</div>
<p class="settings__error" data-dialog-error role="alert"></p>
</div>
<div class="dialog__footer settings__actions">
<button type="button" class="button button--secondary" data-cancel>Cancel</button>
<button type="button" class="button button--danger" data-confirm disabled>Remove</button>
</div>`;
}

export const ADD_SITE_HASH = "#add-site";

export function opensAddSite(hash) {
  return hash === ADD_SITE_HASH;
}

export function renderSection() {
  return html`<h2 class="settings__heading">Sites</h2>
<div class="card">
<div class="card__body">
<p class="settings__error" data-list-error role="alert"></p>
<div data-table></div>
</div>
</div>
<div class="card" id="add-site">
<div class="card__header"><h3 class="card__title">Add a site</h3></div>
<div class="card__body">
<form class="settings__form" data-form novalidate>
<div class="field">
<label class="field__label" for="site-id-input">Site ID</label>
<input class="input" id="site-id-input" name="id" autocomplete="off" required>
</div>
<div class="field">
<label class="field__label" for="site-origins-input">Origins</label>
<textarea class="input" id="site-origins-input" name="origins" rows="3"></textarea>
<span class="field__hint">One origin per line, like https://example.com</span>
</div>
<p class="settings__error" data-form-error role="alert"></p>
<div class="settings__actions"><button type="submit" class="button button--primary">Create site</button></div>
</form>
</div>
</div>
<dialog class="dialog" data-dialog></dialog>`;
}

// Returns { error } or { id, origins }.
export function validateCreate(idText, originsText, sites) {
  const id = String(idText ?? "").trim();
  if (!isValidSiteId(id)) return { error: "A site ID is 1-64 characters of a-z, 0-9 and -." };
  if ((sites || []).some((s) => s.id === id)) return { error: "A site with this ID already exists." };
  const { origins, invalid } = parseOrigins(originsText);
  if (invalid.length > 0) return { error: `Invalid origins: ${invalid.join(", ")}` };
  if (origins.length === 0) return { error: "A site needs at least one origin." };
  return { id, origins };
}

// Resolves to { error } or { id }; never rejects.
export async function createSite(ctx, idText, originsText) {
  const v = validateCreate(idText, originsText, ctx.sites());
  if (v.error) return v;
  try {
    await ctx.client.addSite(v.id, v.origins);
    await ctx.refreshSites();
    ctx.notify(`Site ${v.id} created.`);
    return { id: v.id };
  } catch (e) {
    return { error: errorText(e) };
  }
}

// Resolves to { error } or { id }; never rejects.
export async function removeSite(ctx, id) {
  try {
    await ctx.client.removeSite(id);
    await ctx.refreshSites();
    ctx.notify(`Site ${id} removed.`);
    return { id };
  } catch (e) {
    return { error: errorText(e) };
  }
}

// Resolves to { error } or { id }; never rejects.
export async function setPublic(ctx, id, isPublic) {
  try {
    await ctx.client.setSitePublic(id, isPublic);
    await ctx.refreshSites();
    ctx.notify(`${id} is now ${isPublic ? "public" : "private"}.`);
    return { id };
  } catch (e) {
    return { error: errorText(e) };
  }
}

// Resolves to { error } or { id }; never rejects.
export async function saveOrigins(ctx, id, text) {
  const { origins, invalid } = parseOrigins(text);
  if (invalid.length > 0) return { error: `Invalid origins: ${invalid.join(", ")}` };
  if (origins.length === 0) return { error: "A site needs at least one origin." };
  try {
    await ctx.client.addSite(id, origins);
    await ctx.refreshSites();
    ctx.notify(`Origins of ${id} saved.`);
    return { id };
  } catch (e) {
    return { error: errorText(e) };
  }
}

// Resolves to { error } or { id }; never rejects.
export async function savePathPatterns(ctx, id, text) {
  const { patterns, invalid } = parsePathPatterns(text);
  if (invalid.length > 0) return { error: `Invalid path patterns: ${invalid.join(", ")}` };
  if (patterns.length > 50) return { error: "At most 50 path patterns." };
  try {
    await ctx.client.setPathPatterns(id, patterns);
    await ctx.refreshSites();
    ctx.notify(`Path patterns of ${id} saved.`);
    return { id };
  } catch (e) {
    return { error: errorText(e) };
  }
}

// Resolves to { error } or { id }; never rejects.
export async function deleteData(ctx, id) {
  try {
    await ctx.client.deleteSiteData(id);
    ctx.notify(`All data of ${id} deleted.`);
    return { id };
  } catch (e) {
    return { error: errorText(e) };
  }
}

function errorText(e) {
  return e && e.message ? e.message : String(e);
}

export function mount(root, ctx) {
  setHtml(root, renderSection());
  const tableEl = root.querySelector("[data-table]");
  const listError = root.querySelector("[data-list-error]");
  const form = root.querySelector("[data-form]");
  const formError = root.querySelector("[data-form-error]");
  const submit = form.querySelector("button[type=submit]");
  const dialog = root.querySelector("[data-dialog]");
  const busy = new Set();

  const renderList = (sites = ctx.sites()) => {
    const origin = globalThis.location?.origin ?? "";
    const canister = new URLSearchParams(globalThis.location?.search ?? "").get("canister")?.trim() || null;
    setHtml(tableEl, renderTable(sites, { busy, origin, canister }));
  };
  renderList();
  if (opensAddSite(globalThis.location?.hash ?? "")) {
    const card = root.querySelector("#add-site");
    if (card && typeof card.scrollIntoView === "function") card.scrollIntoView({ block: "start" });
    root.querySelector("#site-id-input")?.focus?.();
  }
  ctx.onSites((sites) => renderList(sites));

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    formError.textContent = "";
    submit.disabled = true;
    const result = await createSite(ctx, form.elements.id.value, form.elements.origins.value);
    submit.disabled = false;
    if (result.error) formError.textContent = result.error;
    else form.reset();
  });

  tableEl.addEventListener("change", async (event) => {
    const input = event.target.closest && event.target.closest("[data-public]");
    if (!input) return;
    const id = input.getAttribute("data-public");
    listError.textContent = "";
    busy.add(id);
    input.disabled = true;
    const result = await setPublic(ctx, id, input.checked);
    busy.delete(id);
    if (result.error) listError.textContent = result.error;
    renderList();
  });

  // Opens a dialog; wire(confirmButton, errorEl) returns a promise of a result.
  const openDialog = (content, run, ready) => {
    setHtml(dialog, content);
    const confirm = dialog.querySelector("[data-confirm]");
    const cancel = dialog.querySelector("[data-cancel]");
    const err = dialog.querySelector("[data-dialog-error]");
    cancel.addEventListener("click", () => dialog.close());
    confirm.addEventListener("click", async () => {
      err.textContent = "";
      confirm.disabled = true;
      const result = await run();
      if (result.error) {
        err.textContent = result.error;
        confirm.disabled = ready ? !ready() : false;
      } else dialog.close();
    });
    dialog.showModal();
  };

  tableEl.addEventListener("click", (event) => {
    const target = event.target;
    if (!target.closest) return;
    const copyBtn = target.closest("[data-copy]");
    if (copyBtn) {
      copyFrom(copyBtn, {
        doc: document,
        clipboard: navigator.clipboard,
        setTimer: (fn, ms) => setTimeout(fn, ms),
        clearTimer: (id) => clearTimeout(id),
      });
      return;
    }
    const editBtn = target.closest("[data-edit]");
    const actionBtn = target.closest("[data-menu-action]");
    if (editBtn) {
      const site = ctx.sites().find((s) => s.id === editBtn.getAttribute("data-edit"));
      if (!site) return;
      openDialog(renderEditDialog(site), () =>
        saveOrigins(ctx, site.id, dialog.querySelector("textarea").value),
      );
      return;
    }
    const patternsBtn = target.closest("[data-edit-patterns]");
    if (patternsBtn) {
      const site = ctx.sites().find((s) => s.id === patternsBtn.getAttribute("data-edit-patterns"));
      if (!site) return;
      openDialog(renderPatternsDialog(site), () =>
        savePathPatterns(ctx, site.id, dialog.querySelector("textarea").value),
      );
      return;
    }
    if (!actionBtn) return;
    const row = actionBtn.closest("[data-site]");
    if (!row) return;
    const id = row.getAttribute("data-site");
    const action = actionBtn.getAttribute("data-menu-action");
    const confirmTyped = (content, run) => {
      const ready = () => canConfirm(dialog.querySelector("[data-typed]").value, id);
      openDialog(content, run, ready);
      const typed = dialog.querySelector("[data-typed]");
      const confirm = dialog.querySelector("[data-confirm]");
      typed.addEventListener("input", () => {
        confirm.disabled = !ready();
      });
    };
    if (action === "remove") confirmTyped(renderDialogContent(id), () => removeSite(ctx, id));
    else if (action === "delete-data") confirmTyped(renderDeleteDataDialog(id), () => deleteData(ctx, id));
  });
}
