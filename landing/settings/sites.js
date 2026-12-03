// Settings section: list, create and remove sites.
import { escape } from "../dashboard/chart.js";
import { isValidSiteId, parseOrigins } from "./validate.js";

export function renderTable(sites) {
  if (!sites || sites.length === 0) return `<p class="field__hint">No sites yet.</p>`;
  const rows = sites
    .map(
      (s) => `<tr>
<td>${escape(s.id)}</td>
<td>${escape(s.origins.join(", "))}</td>
<td>${s.isPublic ? "Public" : "Private"}</td>
<td><button type="button" class="button button--danger button--sm" data-remove="${escape(s.id)}">Remove</button></td>
</tr>`,
    )
    .join("\n");
  return `<div class="table-wrap"><table class="table">
<thead><tr><th>ID</th><th>Origins</th><th>Visibility</th><th></th></tr></thead>
<tbody>
${rows}
</tbody></table></div>`;
}

export function renderDialogContent(id) {
  return `<div class="dialog__header"><h3 class="dialog__title">Remove site ${escape(id)}?</h3></div>
<div class="dialog__body">
<label><input type="checkbox" data-delete-data> Also delete all stored data of this site</label>
<p class="settings__error" data-dialog-error role="alert"></p>
</div>
<div class="dialog__footer settings__actions">
<button type="button" class="button button--secondary" data-cancel>Cancel</button>
<button type="button" class="button button--danger" data-confirm>Remove</button>
</div>`;
}

export function renderSection() {
  return `<div class="card">
<div class="card__header"><h2 class="card__title">Sites</h2></div>
<div class="card__body">
<div data-table></div>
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
export async function removeSite(ctx, id, deleteData) {
  try {
    if (deleteData) await ctx.client.deleteSiteData(id);
    await ctx.client.removeSite(id);
    await ctx.refreshSites();
    ctx.notify(`Site ${id} removed.`);
    return { id };
  } catch (e) {
    return { error: errorText(e) };
  }
}

function errorText(e) {
  return e && e.message ? e.message : String(e);
}

export function mount(root, ctx) {
  root.innerHTML = renderSection();
  const tableEl = root.querySelector("[data-table]");
  const form = root.querySelector("[data-form]");
  const formError = root.querySelector("[data-form-error]");
  const submit = form.querySelector("button[type=submit]");
  const dialog = root.querySelector("[data-dialog]");

  const renderList = (sites) => {
    tableEl.innerHTML = renderTable(sites);
  };
  renderList(ctx.sites());
  ctx.onSites(renderList);

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    formError.textContent = "";
    submit.disabled = true;
    const result = await createSite(ctx, form.elements.id.value, form.elements.origins.value);
    submit.disabled = false;
    if (result.error) formError.textContent = result.error;
    else form.reset();
  });

  tableEl.addEventListener("click", (event) => {
    const btn = event.target.closest && event.target.closest("[data-remove]");
    if (!btn) return;
    const id = btn.getAttribute("data-remove");
    dialog.innerHTML = renderDialogContent(id);
    const confirm = dialog.querySelector("[data-confirm]");
    const err = dialog.querySelector("[data-dialog-error]");
    dialog.querySelector("[data-cancel]").addEventListener("click", () => dialog.close());
    confirm.addEventListener("click", async () => {
      err.textContent = "";
      confirm.disabled = true;
      const result = await removeSite(ctx, id, dialog.querySelector("[data-delete-data]").checked);
      confirm.disabled = false;
      if (result.error) err.textContent = result.error;
      else dialog.close();
    });
    dialog.showModal();
  });
}
