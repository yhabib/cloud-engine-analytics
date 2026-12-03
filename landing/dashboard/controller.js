// Dashboard logic without any DOM: dependencies come in, `render(state)` goes out.
import { parseParams, toSearch, rangeDays, priorDays } from "./range.js";
import { METRICS } from "./metrics.js";
import { renderLoading, renderError } from "./panels.js";
import { renderGround } from "./ground.js";
import { renderNotice, renderNotOwner, renderCreateSite, renderWaiting, hasData, RETENTION_DAYS, POLL_MS } from "./onboarding.js";
import { validateCreate } from "../settings/sites.js";

const NO_CANISTER = "Add ?canister=<canister-id> to the address to open a dashboard.";
const NOT_PUBLIC = "This site is not public. Sign in as an owner to see it.";
const NO_SITE = "There is no site with this ID.";
const SIGN_IN = { label: "Sign in", action: "sign-in" };

export function errorMessage(error) {
  const text = String((error && error.message) || error || "Something went wrong.");
  if (/not authorized/i.test(text)) return NOT_PUBLIC;
  if (/unknown site/i.test(text)) return NO_SITE;
  return text;
}

// `search` is the current query string, or a function that returns it
// (Retry re-reads the address).
export function createController({
  createClient,
  createAuth,
  search,
  setSearch,
  todayDay,
  render,
  trackerUrl = "/tracker.js",
  setTimer = globalThis.setTimeout,
  clearTimer = globalThis.clearTimeout,
}) {
  const readSearch = typeof search === "function" ? search : () => search;
  let params = parseParams(readSearch());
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
    prior: null,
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
    // `stats` and `prior` are set only together with the report; any new html clears them.
    state = { ...state, ...("html" in patch ? { stats: null, prior: null } : {}), ...patch };
    render({ ...state, sites: [...state.sites] });
  };

  // Missing site and not-public (when signed out) are notices; the rest is an error.
  const failureHtml = (error) => {
    const text = String((error && error.message) || error || "");
    if (/unknown site/i.test(text)) {
      const href = "/dashboard.html" + toSearch({ canister: params.canister, range: state.range, metric: state.metric });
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
      const statsCall = client.stats(site, from, to);
      const p = priorDays(range, todayDay());
      // The period before never fails the load: any problem means no comparison.
      const priorCall = (async () => {
        try {
          const before = await client.stats(site, p.from, p.to);
          return hasData(before) ? before : null;
        } catch {
          return null;
        }
      })();
      const stats = await statsCall;
      if (id !== seq) return;
      if (!hasData(stats) && state.signedIn) {
        const wide = await retentionStats(site);
        if (id !== seq) return;
        if (!hasData(wide)) {
          emit({
            html: renderWaiting({ site, canisterId: params.canister, trackerUrl }),
            busy: false,
          });
          schedule();
          return;
        }
      }
      const prior = await priorCall;
      if (id !== seq) return;
      emit({ html: renderGround(stats), stats, prior, busy: false });
    } catch (error) {
      if (id !== seq) return;
      emit({ html: failureHtml(error), busy: false });
    }
  }

  async function start() {
    stopTimer();
    const id = ++seq;
    params = parseParams(readSearch());
    retryLoad = false;
    creating = false;
    state = { ...state, range: params.range, metric: params.metric, message: "", site: null, sites: [] };
    if (!params.canister) {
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
        canisterId: params.canister,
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
          emit({ html: renderNotOwner({ principal, canisterId: params.canister }), busy: false });
          return;
        }
        if (!params.site) {
          emit({ html: renderError(errorMessage(error)), busy: false });
          return;
        }
      }
      if (id !== seq) return;
      const site = params.site ?? ids[0] ?? null;
      if (!site) {
        if (signedIn) {
          creating = true;
          emit({ html: renderCreateSite(), busy: false });
        } else {
          emit({ html: renderNotice({ text: "No public sites yet. Sign in to see your sites.", action: SIGN_IN }), busy: false });
        }
        return;
      }
      state = { ...state, sites: sitesWith(ids, site), site };
      retryLoad = true;
      await load();
    } catch (error) {
      if (id !== seq) return;
      emit({ html: renderError(errorMessage(error)), busy: false });
    }
  }

  function writeUrl() {
    setSearch(toSearch({ canister: params.canister, site: state.site, range: state.range, metric: state.metric }));
  }

  return {
    start,
    retry() {
      return retryLoad ? load() : start();
    },
    selectSite(site) {
      if (!params.canister || !site || site === state.site) return Promise.resolve();
      state = { ...state, site, sites: sitesWith(state.sites, site), message: "" };
      writeUrl();
      return load();
    },
    selectMetric(id) {
      if (!METRICS.some((m) => m.id === id) || id === state.metric) return;
      state = { ...state, metric: id };
      if (params.canister) writeUrl();
      emit();
    },
    selectRange(range) {
      if (!params.canister || range === state.range || !state.site) return Promise.resolve();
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
      state = { ...state, sites: [v.id], site: v.id, message: "" };
      writeUrl();
      retryLoad = true;
      await load();
      return { id: v.id };
    },
    live(site) {
      if (!client) return Promise.reject(new Error("No client yet."));
      return client.live(site);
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
