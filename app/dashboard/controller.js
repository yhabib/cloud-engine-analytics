// Dashboard logic without any DOM: dependencies come in, `render(state)` goes out.
import { parseParams, rangeDays } from "./range.js";
import { parseRoute, sitePath } from "./routes.js";
import { renderSiteList } from "./site-list.js";
import { METRICS } from "./metrics.js";
import { renderLoading, renderError } from "./panels.js";
import { renderGround } from "./ground.js";
import { renderNotice, renderNotOwner, renderCreateSite, renderWaiting, hasData, RETENTION_DAYS, POLL_MS } from "./onboarding.js";
import { validateCreate } from "../settings/sites.js";

const NO_CANISTER =
  "This app does not know its analytics canister. Build it with ANALYTICS_CANISTER_ID, deploy it with icp deploy next to the analytics canister, or add ?canister=<canister-id> to the address for development.";
const NOT_PUBLIC = "This site is not public. Sign in as an owner to see it.";
const NO_PAGE = "This page does not exist.";
const NO_SITE = "There is no site with this ID.";
const SIGN_IN = { label: "Sign in", action: "sign-in" };

export function errorMessage(error) {
  const text = String((error && error.message) || error || "Something went wrong.");
  if (/not authorized/i.test(text)) return NOT_PUBLIC;
  if (/unknown site/i.test(text)) return NO_SITE;
  return text;
}

// `search` and `pathname` are the current address parts, or functions that
// return them (Retry re-reads the address). `setUrl` rewrites the address
// without a new page, `navigate` goes to another page.
export function createController({
  createClient,
  createAuth,
  search,
  pathname = "/sites",
  canisterId = null,
  setUrl,
  navigate,
  todayDay,
  render,
  trackerUrl = "/tracker.js",
  setTimer = globalThis.setTimeout,
  clearTimer = globalThis.clearTimeout,
}) {
  const readSearch = typeof search === "function" ? search : () => search;
  const readPath = typeof pathname === "function" ? pathname : () => pathname;
  let params = parseParams(readSearch());
  let route = parseRoute(readPath());
  let auth = null;
  let client = null;
  let seq = 0;
  let retryLoad = false;
  let creating = false; // the create-first-site form is open
  let submitting = false;
  let state = {
    html: "",
    sites: [],
    site: null,
    range: params.range,
    metric: params.metric,
    stats: null,
    signedIn: false,
    principal: null,
    busy: true,
    message: "",
  };

  let timer = null;
  const stopTimer = () => {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  };
  const retentionStats = (site) =>
    client.stats(site, todayDay() - (RETENTION_DAYS - 1), todayDay());
  const schedule = () => {
    timer = setTimer(check, POLL_MS);
  };

  async function check() {
    timer = null;
    const id = ++seq;
    const site = state.site;
    let found = false;
    try {
      found = hasData(await retentionStats(site));
    } catch {
      found = false;
    }
    if (id !== seq) return;
    if (found) return load();
    schedule();
  }

  const emit = (patch = {}) => {
    // `stats` is set only together with the report; any new html clears it.
    state = { ...state, ...("html" in patch ? { stats: null } : {}), ...patch };
    render({ ...state, sites: [...state.sites] });
  };

  // Missing site and not-public (when signed out) are notices; the rest is an error.
  const failureHtml = (error) => {
    const text = String((error && error.message) || error || "");
    if (/unknown site/i.test(text)) {
      const href = sitePath(null, { canister: params.canister ?? undefined });
      return renderNotice({ text: NO_SITE, action: { label: "Show all sites", href } });
    }
    if (!state.signedIn && /not authorized/i.test(text)) {
      return renderNotice({ text: NOT_PUBLIC, action: SIGN_IN });
    }
    return renderError(errorMessage(error));
  };

  const sitesWith = (sites, site) => (site && !sites.includes(site) ? [...sites, site] : sites);

  async function load() {
    stopTimer();
    const id = ++seq;
    const { site, range } = state;
    emit({ html: renderLoading() });
    try {
      const { from, to } = rangeDays(range, todayDay());
      const stats = await client.stats(site, from, to);
      if (id !== seq) return;
      if (!hasData(stats) && state.signedIn) {
        const wide = await retentionStats(site);
        if (id !== seq) return;
        if (!hasData(wide)) {
          emit({
            html: renderWaiting({ site, canisterId, trackerUrl }),
            busy: false,
          });
          schedule();
          return;
        }
      }
      emit({ html: renderGround(stats), stats, busy: false });
    } catch (error) {
      if (id !== seq) return;
      emit({ html: failureHtml(error), busy: false });
    }
  }

  async function start() {
    stopTimer();
    const id = ++seq;
    const search = readSearch();
    params = parseParams(search);
    route = parseRoute(readPath());
    const canister = params.canister ?? undefined;
    if (route.name === "home") {
      setUrl(sitePath(null, { canister }));
      route = { name: "sites" };
    }
    // Carried into the site links only when they are in the address.
    const query = new URLSearchParams(search);
    const carried = {
      canister,
      range: query.get("range") === params.range ? params.range : undefined,
      metric: query.get("metric") === params.metric ? params.metric : undefined,
    };
    retryLoad = false;
    creating = false;
    state = { ...state, range: params.range, metric: params.metric, message: "", site: null, sites: [] };
    if (route.name === "unknown") {
      emit({ html: renderNotice({ text: NO_PAGE, action: { label: "Show all sites", href: sitePath(null, { canister }) } }), busy: false, signedIn: false, principal: null });
      return;
    }
    if (!canisterId) {
      emit({ html: renderNotice({ text: NO_CANISTER, action: { label: "Read the docs", href: "/docs/index.html" } }), busy: false, signedIn: false, principal: null });
      return;
    }
    emit({ html: renderLoading(), busy: true });
    try {
      if (!auth) auth = await createAuth();
      if (id !== seq) return;
      const signedIn = auth.isAuthenticated();
      const principal = signedIn ? auth.principal() : null;
      client = createClient({
        canisterId,
        ...(signedIn ? { identity: auth.identity() } : {}),
      });
      state = { ...state, signedIn, principal };
      let ids = [];
      try {
        ids = signedIn
          ? (await client.listSites()).map((s) => s.id)
          : await client.listPublicSites();
      } catch (error) {
        if (id !== seq) return;
        if (signedIn && /not an owner/i.test(String(error && error.message))) {
          emit({ html: renderNotOwner({ principal, canisterId }), busy: false });
          return;
        }
        if (route.name !== "site") {
          emit({ html: renderError(errorMessage(error)), busy: false });
          return;
        }
      }
      if (id !== seq) return;
      if (route.name === "sites") {
        if (ids.length === 0) {
          if (signedIn) {
            creating = true;
            emit({ html: renderCreateSite(), busy: false });
          } else {
            emit({ html: renderNotice({ text: "No public sites yet. Sign in to see your sites.", action: SIGN_IN }), busy: false });
          }
        } else {
          emit({ html: renderSiteList({ sites: ids, ...carried }), busy: false });
        }
        return;
      }
      const site = route.site;
      state = { ...state, sites: sitesWith(ids, site), site };
      retryLoad = true;
      await load();
    } catch (error) {
      if (id !== seq) return;
      emit({ html: renderError(errorMessage(error)), busy: false });
    }
  }

  function writeUrl() {
    setUrl(sitePath(state.site, { canister: params.canister ?? undefined, range: state.range, metric: state.metric }));
  }

  return {
    start,
    retry() {
      return retryLoad ? load() : start();
    },
    selectSite(site) {
      if (!canisterId || !site || site === state.site) return Promise.resolve();
      stopTimer();
      seq++;
      navigate(sitePath(site, { canister: params.canister ?? undefined, range: state.range, metric: state.metric }));
      return Promise.resolve();
    },
    selectMetric(id) {
      if (!METRICS.some((m) => m.id === id) || id === state.metric) return;
      state = { ...state, metric: id };
      if (canisterId) writeUrl();
      emit();
    },
    selectRange(range) {
      if (!canisterId || range === state.range || !state.site) return Promise.resolve();
      state = { ...state, range, message: "" };
      writeUrl();
      return load();
    },
    async createSite(idText, originsText) {
      if (!creating || submitting || !state.signedIn || !client) {
        return { error: "No site form is open." };
      }
      const v = validateCreate(idText, originsText, []);
      const form = { id: idText, origins: originsText };
      if (v.error) {
        emit({ html: renderCreateSite({ error: v.error, ...form }) });
        return { error: v.error };
      }
      stopTimer();
      const id = ++seq;
      submitting = true;
      emit({ html: renderCreateSite({ busy: true, ...form }) });
      try {
        await client.addSite(v.id, v.origins);
      } catch (error) {
        submitting = false;
        const message = errorMessage(error);
        if (id === seq) emit({ html: renderCreateSite({ error: message, ...form }) });
        return { error: message };
      }
      submitting = false;
      if (id !== seq) return { id: v.id };
      creating = false;
      navigate(sitePath(v.id, { canister: params.canister ?? undefined }));
      return { id: v.id };
    },
    async signIn() {
      stopTimer();
      seq++;
      try {
        if (!auth) auth = await createAuth();
        await auth.login();
      } catch {
        emit({ message: "Sign-in failed or was cancelled." });
        return;
      }
      return start();
    },
    async signOut() {
      stopTimer();
      seq++;
      try {
        await auth.logout();
      } catch {
        emit({ message: "Sign-out failed." });
        return;
      }
      return start();
    },
  };
}
