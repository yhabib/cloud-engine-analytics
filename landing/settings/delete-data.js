import { escape } from "../dashboard/chart.js";

/** The dialog's confirm button is enabled only for an exact, untrimmed match. */
export function canConfirm(typed, siteId) {
  return typeof siteId === "string" && siteId !== "" && typed === siteId;
}

export function siteOptionsHtml(sites, selected) {
  return sites
    .map((s) => `<option value="${escape(s.id)}"${s.id === selected ? " selected" : ""}>${escape(s.id)}</option>`)
    .join("");
}

export function dialogHtml(siteId) {
  const id = escape(siteId);
  return `<div class="dialog__header"><h3 class="dialog__title">Delete all data of ${id}?</h3></div>
<div class="dialog__body">
  <p>This cannot be undone. Type <strong>${id}</strong> to confirm.</p>
  <div class="field">
    <label class="field__label" for="delete-data-confirm">Site ID</label>
    <input class="input" id="delete-data-confirm" type="text" autocomplete="off" spellcheck="false">
  </div>
  <p class="settings__error" data-error hidden></p>
</div>
<div class="dialog__footer">
  <button type="button" class="button button--secondary" data-cancel>Cancel</button>
  <button type="button" class="button button--danger" data-confirm disabled>Delete all data</button>
</div>`;
}

export function cardHtml(sites, selected) {
  const body = sites.length
    ? `<div class="field">
        <label class="field__label" for="delete-data-site">Site</label>
        <select class="input" id="delete-data-site">${siteOptionsHtml(sites, selected)}</select>
      </div>
      <div class="settings__actions"><button type="button" class="button button--danger" data-open>Delete all data</button></div>`
    : `<p>No sites yet.</p>`;
  return `<div class="card">
  <div class="card__header"><h2 class="card__title">Delete site data</h2></div>
  <div class="card__body">
    <p>This deletes every stored day of the site's stats and cannot be undone; the site, its origins and its public setting stay.</p>
    ${body}
  </div>
</div>
<dialog class="dialog" data-dialog></dialog>`;
}

/** Deletes the data; resolves to { ok: true } or { ok: false, error } (the Error message). */
export async function confirmDelete(ctx, siteId) {
  try {
    await ctx.client.deleteSiteData(siteId);
  } catch (error) {
    return { ok: false, error: String((error && error.message) || error || "Something went wrong.") };
  }
  ctx.notify(`All data of ${siteId} deleted.`);
  return { ok: true };
}

export function mount(root, ctx) {
  let sites = ctx.sites();
  let selected = sites[0]?.id ?? "";

  const render = () => {
    root.innerHTML = cardHtml(sites, selected);
    const select = root.querySelector("#delete-data-site");
    const dialog = root.querySelector("[data-dialog]");
    if (!select) return;
    select.addEventListener("change", () => {
      selected = select.value;
    });
    root.querySelector("[data-open]").addEventListener("click", () => openDialog(dialog, selected));
  };

  const openDialog = (dialog, siteId) => {
    dialog.innerHTML = dialogHtml(siteId);
    const input = dialog.querySelector("input");
    const confirm = dialog.querySelector("[data-confirm]");
    const cancel = dialog.querySelector("[data-cancel]");
    const error = dialog.querySelector("[data-error]");
    input.value = "";
    input.addEventListener("input", () => {
      confirm.disabled = !canConfirm(input.value, siteId);
    });
    cancel.addEventListener("click", () => dialog.close());
    confirm.addEventListener("click", async () => {
      if (!canConfirm(input.value, siteId)) return;
      confirm.disabled = true;
      cancel.disabled = true;
      error.hidden = true;
      const result = await confirmDelete(ctx, siteId);
      if (result.ok) {
        dialog.close();
        return;
      }
      error.textContent = result.error;
      error.hidden = false;
      cancel.disabled = false;
      confirm.disabled = !canConfirm(input.value, siteId);
    });
    dialog.showModal();
  };

  ctx.onSites((next) => {
    sites = next;
    if (!sites.some((s) => s.id === selected)) selected = sites[0]?.id ?? "";
    render();
  });
  render();
}
