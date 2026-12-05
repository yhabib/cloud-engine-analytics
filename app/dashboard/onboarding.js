import { escape } from "./chart.js";
import { isCanisterId } from "./canister-id.js";

export const RETENTION_DAYS = 396;
export const POLL_MS = 5000;

export function ownerCommand(canisterId, principal) {
  return `icp canister call -e ic ${canisterId} add_owner '(principal "${principal}")'`;
}

export function renderNotOwner({ principal, canisterId }) {
  return `<div class="dashboard__state onboarding">
<p>This Internet Identity is not an owner yet.</p>
<p>Your principal: <code data-principal>${escape(principal)}</code></p>
<p>An owner or a controller of the canister can add it with this command:</p>
<pre class="snippet"><code data-command>${escape(ownerCommand(canisterId, principal))}</code></pre>
<button type="button" class="button" data-action="retry">Check again</button>
</div>`;
}

export function renderNotice({ text, action }) {
  const button = action.href !== undefined
    ? `<a class="button button--primary" href="${escape(action.href)}">${escape(action.label)}</a>`
    : `<button type="button" class="button button--primary" data-action="${escape(action.action)}">${escape(action.label)}</button>`;
  return `<div class="dashboard__state" data-notice>
<p>${escape(text)}</p>
${button}
</div>`;
}

export function renderCreateSite({ error = "", busy = false, id = "", origins = "" } = {}) {
  return `<div class="card onboarding">
<div class="card__header"><h2 class="card__title">Create your first site</h2></div>
<div class="card__body">
<form class="settings__form" data-form="create-site" novalidate>
<div class="field">
<label class="field__label" for="create-site-id">Site ID</label>
<input class="input" id="create-site-id" name="id" type="text" autocomplete="off" spellcheck="false" aria-describedby="create-site-id-hint" value="${escape(id)}">
<span class="field__hint" id="create-site-id-hint">A short name for this site, used in the tracking snippet. Lowercase letters, digits and hyphens, up to 64 characters.</span>
</div>
<div class="field">
<label class="field__label" for="create-site-origins">Origins</label>
<textarea class="input" id="create-site-origins" name="origins" rows="3" aria-describedby="create-site-origins-hint">${escape(origins)}</textarea>
<span class="field__hint" id="create-site-origins-hint">The addresses your site is served from, one per line, like https://example.com. Visits from other addresses are not counted.</span>
</div>
<p class="settings__error" data-form-error role="alert">${escape(error)}</p>
<button type="submit" class="button button--primary"${busy ? " disabled" : ""}>Create site</button>
</form>
</div>
</div>`;
}

// The analytics canister's URL for the tracker's beacons. When the dashboard is
// served from a canister subdomain, the analytics canister lives on the same
// gateway; anywhere else (custom domains, bare localhost) use icp.net.
export function canisterUrl(location, canisterId) {
  const fallback = `https://${canisterId}.icp.net`;
  const protocol = location && location.protocol;
  const host = location && location.host;
  if (typeof protocol !== "string" || typeof host !== "string") return fallback;
  const dot = host.indexOf(".");
  if (dot < 0 || !isCanisterId(host.slice(0, dot))) return fallback;
  return `${protocol}//${canisterId}${host.slice(dot)}`;
}

export function installSnippet({ site, canisterId, trackerUrl, location }) {
  return `<script defer src="${trackerUrl}" data-site-id="${site}" data-canister-url="${canisterUrl(location, canisterId)}"></script>`;
}

export function renderWaiting({ site, canisterId, trackerUrl, location }) {
  return `<div class="dashboard__state onboarding" data-waiting>
<p>Site <strong>${escape(site)}</strong> has no data yet.</p>
<pre class="snippet"><code data-snippet>${escape(installSnippet({ site, canisterId, trackerUrl, location }))}</code></pre>
<p>Add this snippet to every page of the app.</p>
<p role="status">Waiting for the first visit…</p>
</div>`;
}

export function hasData(stats) {
  if (!stats) return false;
  return (
    (stats.total?.views ?? 0) > 0 ||
    (stats.days?.length ?? 0) > 0 ||
    (stats.events?.length ?? 0) > 0
  );
}
