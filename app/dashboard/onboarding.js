// @ts-check
import { html } from "@cloud-engine-analytics/shared/ui/html.js";
import { isCanisterId } from "../lib/canister-id.js";

export const RETENTION_DAYS = 396;
export const POLL_MS = 5000;

/**
 * @param {string | null | undefined} canisterId
 * @param {string | null} principal
 */
export function ownerCommand(canisterId, principal) {
  return `icp canister call -e ic ${canisterId} add_owner '(principal "${principal}")'`;
}

/** @param {{ principal: string | null, canisterId?: string | null }} options */
export function renderNotOwner({ principal, canisterId }) {
  return html`<div class="dashboard__state onboarding">
<p>This Internet Identity is not an owner yet.</p>
<p>Your principal: <code data-principal>${principal}</code></p>
<p>An owner or a controller of the canister can add it with this command:</p>
<pre class="snippet"><code data-command>${ownerCommand(canisterId, principal)}</code></pre>
<button type="button" class="button" data-action="retry">Check again</button>
</div>`;
}

/** @param {{ text: string, action: { label: string, href?: string, action?: string } }} options */
export function renderNotice({ text, action }) {
  const button =
    action.href !== undefined
      ? html`<a class="button button--primary" href="${action.href}">${action.label}</a>`
      : html`<button type="button" class="button button--primary" data-action="${action.action}">${action.label}</button>`;
  return html`<div class="dashboard__state" data-notice>
<p>${text}</p>
${button}
</div>`;
}

/** @param {{ error?: string, busy?: boolean, id?: string, origins?: string }} [options] */
export function renderCreateSite({ error = "", busy = false, id = "", origins = "" } = {}) {
  return html`<div class="card onboarding">
<div class="card__header"><h2 class="card__title">Create your first site</h2></div>
<div class="card__body">
<form class="settings__form" data-form="create-site" novalidate>
<div class="field">
<label class="field__label" for="create-site-id">Site ID</label>
<input class="input" id="create-site-id" name="id" type="text" autocomplete="off" spellcheck="false" aria-describedby="create-site-id-hint" value="${id}">
<span class="field__hint" id="create-site-id-hint">A short name for this site, used in the tracking snippet. Lowercase letters, digits and hyphens, up to 64 characters.</span>
</div>
<div class="field">
<label class="field__label" for="create-site-origins">Origins</label>
<textarea class="input" id="create-site-origins" name="origins" rows="3" aria-describedby="create-site-origins-hint">${origins}</textarea>
<span class="field__hint" id="create-site-origins-hint">The addresses your site is served from, one per line, like https://example.com. Visits from other addresses are not counted.</span>
</div>
<p class="settings__error" data-form-error role="alert">${error}</p>
<button type="submit" class="button button--primary"${busy ? " disabled" : ""}>Create site</button>
</form>
</div>
</div>`;
}

// The analytics canister's URL for the tracker's beacons. When the dashboard is
// served from a canister subdomain, the analytics canister lives on the same
// gateway; anywhere else (custom domains, bare localhost) use icp.net.
/**
 * @param {{ protocol?: string, host?: string } | null | undefined} location
 * @param {string | null | undefined} canisterId
 */
export function canisterUrl(location, canisterId) {
  const fallback = `https://${canisterId}.icp.net`;
  const protocol = location && location.protocol;
  const host = location && location.host;
  if (typeof protocol !== "string" || typeof host !== "string") return fallback;
  const dot = host.indexOf(".");
  if (dot < 0 || !isCanisterId(host.slice(0, dot))) return fallback;
  return `${protocol}//${canisterId}${host.slice(dot)}`;
}

/** @param {{ site: string, canisterId?: string | null, trackerUrl?: string, location?: { protocol?: string, host?: string } | null }} options */
export function installSnippet({ site, canisterId, trackerUrl, location }) {
  return `<script defer src="${trackerUrl}" data-site-id="${site}" data-canister-url="${canisterUrl(location, canisterId)}"></script>`;
}

/** @param {{ site: string, canisterId?: string | null, trackerUrl?: string, location?: { protocol?: string, host?: string } | null }} options */
export function renderWaiting({ site, canisterId, trackerUrl, location }) {
  return html`<div class="dashboard__state onboarding" data-waiting>
<p>Site <strong>${site}</strong> has no data yet.</p>
<pre class="snippet"><code data-snippet>${installSnippet({ site, canisterId, trackerUrl, location })}</code></pre>
<p>Add this snippet to every page of the app.</p>
<p role="status">Waiting for the first visit…</p>
</div>`;
}

/** @param {{ total?: { views?: number }, days?: readonly unknown[], events?: readonly unknown[] } | null | undefined} stats */
export function hasData(stats) {
  if (!stats) return false;
  return (stats.total?.views ?? 0) > 0 || (stats.days?.length ?? 0) > 0 || (stats.events?.length ?? 0) > 0;
}
