// Site settings section: edit a site's allowed origins and switch it public or private.
import { escape } from "../dashboard/chart.js";
import { parseOrigins } from "./validate.js";

export const NO_ORIGINS = "A site needs at least one origin.";

function errorText(error) {
  return String((error && error.message) || error || "Something went wrong.");
}

/** The site to select: keep `current` if it still exists, otherwise the first. */
export function pickSelection(sites, current) {
  if (!sites.length) return null;
  return sites.some((s) => s.id === current) ? current : sites[0].id;
}

/** Selection after a site list change; the draft belongs to the old selection. */
export function reconcile(sites, selectedId, draft) {
  const next = pickSelection(sites, selectedId);
  return { selectedId: next, draft: next === selectedId ? draft : null };
}

/** Textarea content for a site: one origin per line. */
export function originsText(site) {
  return site ? site.origins.join("\n") : "";
}

/**
 * Markup of the card. state: { selectedId, draft (textarea text, optional),
 * busy, error }.
 */
export function renderHtml(sites, state = {}) {
  const { busy = false, error = "" } = state;
  const selectedId = pickSelection(sites, state.selectedId);
  const head = `<div class="card__header"><h2 class="card__title">Site settings</h2></div>`;
  if (selectedId === null) {
    return `<div class="card">${head}<div class="card__body"><p>No sites yet.</p></div></div>`;
  }
  const site = sites.find((s) => s.id === selectedId);
  const dis = busy ? " disabled" : "";
  const text = state.draft ?? originsText(site);
  const options = sites
    .map((s) => `<option value="${escape(s.id)}"${s.id === selectedId ? " selected" : ""}>${escape(s.id)}</option>`)
    .join("");
  const err = error ? `<p class="settings__error" role="alert">${escape(error)}</p>` : "";
  return (
    `<div class="card">${head}<div class="card__body settings__form">` +
    `<div class="field"><label class="field__label" for="site-settings-site">Site</label>` +
    `<select class="input" id="site-settings-site" data-role="site"${dis}>${options}</select></div>` +
    `<div class="field"><label class="field__label" for="site-settings-origins">Allowed origins</label>` +
    `<textarea class="input" id="site-settings-origins" data-role="origins" rows="4"${dis}>${escape(text)}</textarea>` +
    `<p class="field__hint">One origin per line, for example https://example.com</p></div>` +
    `<div class="settings__actions"><button type="button" class="button button--primary" data-role="save"${dis}>Save</button></div>` +
    `<fieldset class="field"><legend class="field__label">Visibility</legend>` +
    `<label><input type="radio" name="site-settings-visibility" value="public" data-role="visibility"${site.isPublic ? " checked" : ""}${dis}> Public: anyone can see the stats on the dashboard</label><br>` +
    `<label><input type="radio" name="site-settings-visibility" value="private" data-role="visibility"${site.isPublic ? "" : " checked"}${dis}> Private: only owners can see the stats</label>` +
    `</fieldset>${err}</div></div>`
  );
}

/** Validate the textarea; returns { origins } or { error }. */
export function validateOrigins(text) {
  const { origins, invalid } = parseOrigins(text);
  if (invalid.length) return { error: `Invalid origins: ${invalid.join(", ")}` };
  if (!origins.length) return { error: NO_ORIGINS };
  return { origins };
}

/** Save origins; returns { error } on failure, {} on success. Never throws. */
export async function saveOrigins(ctx, id, text) {
  const result = validateOrigins(text);
  if (result.error) return { error: result.error };
  try {
    await ctx.client.addSite(id, result.origins);
    await ctx.refreshSites();
  } catch (e) {
    return { error: errorText(e) };
  }
  ctx.notify(`Origins of ${id} saved.`);
  return {};
}

/** Change visibility; returns { error } on failure, {} on success. Never throws. */
export async function changeVisibility(ctx, id, isPublic) {
  try {
    await ctx.client.setSitePublic(id, isPublic);
    await ctx.refreshSites();
  } catch (e) {
    return { error: errorText(e) };
  }
  ctx.notify(`${id} is now ${isPublic ? "public" : "private"}.`);
  return {};
}

export function mount(root, ctx) {
  let selectedId = pickSelection(ctx.sites(), null);
  let draft = null; // unsaved textarea text, null when untouched
  let busy = false;
  let error = "";

  // Listeners live on a child of root, so the shell emptying root drops them.
  const wrap = root.ownerDocument.createElement("div");
  root.replaceChildren(wrap);

  const draw = () => {
    const sites = ctx.sites();
    ({ selectedId, draft } = reconcile(sites, selectedId, draft));
    wrap.innerHTML = renderHtml(sites, { selectedId, draft: draft ?? undefined, busy, error });
  };

  const run = async (action) => {
    busy = true;
    error = "";
    draw();
    const result = await action();
    busy = false;
    error = result.error || "";
    draw();
  };

  wrap.addEventListener("input", (e) => {
    if (e.target.dataset?.role === "origins") draft = e.target.value;
  });
  wrap.addEventListener("change", (e) => {
    const role = e.target.dataset?.role;
    if (role === "site") {
      selectedId = e.target.value;
      draft = null;
      error = "";
      draw();
    } else if (role === "visibility") {
      const id = selectedId;
      run(() => changeVisibility(ctx, id, e.target.value === "public"));
    }
  });
  wrap.addEventListener("click", (e) => {
    if (e.target.closest?.('[data-role="save"]') && !busy) {
      const id = selectedId;
      const text = wrap.querySelector('[data-role="origins"]').value;
      run(async () => {
        const result = await saveOrigins(ctx, id, text);
        if (!result.error) draft = null;
        else draft = text;
        return result;
      });
    }
  });
  ctx.onSites(() => {
    if (!busy) draw();
  });
  draw();
}
