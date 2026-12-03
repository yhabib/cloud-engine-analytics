// Dashboard logic without any DOM: dependencies come in, `render(state)` goes out.
import { parseParams, toSearch, rangeDays } from "./range.js";
import { renderReport, renderLoading, renderEmpty, renderError } from "./panels.js";
import { renderNotOwner, renderCreateSite } from "./onboarding.js";
import { validateCreate } from "../settings/sites.js";

const NO_CANISTER = "Add ?canister=<canister-id> to the address to open a dashboard.";

export function errorMessage(error) {
  const text = String((error && error.message) || error || "Something went wrong.");
  if (/not authorized/i.test(text)) return "This site is not public. Sign in as an owner to see it.";
  if (/unknown site/i.test(text)) return "There is no site with this ID.";
  return text;
}

// `search` is the current query string, or a function that returns it
// (Retry re-reads the address).
export function createController({ createClient, createAuth, search, setSearch, todayDay, render }) {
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
    signedIn: false,
    principal: null,
    busy: true,
    message: "",
  };

  const emit = (patch = {}) => {
    state = { ...state, ...patch };
    render({ ...state, sites: [...state.sites] });
  };

  const sitesWith = (sites, site) => (site && !sites.includes(site) ? [...sites, site] : sites);

  async function load() {
    const id = ++seq;
    const { site, range } = state;
    emit({ html: renderLoading() });
    try {
      const { from, to } = rangeDays(range, todayDay());
      const stats = await client.stats(site, from, to);
      if (id !== seq) return;
      emit({ html: renderReport(stats, range), busy: false });
    } catch (error) {
      if (id !== seq) return;
      emit({ html: renderError(errorMessage(error)), busy: false });
    }
  }

  async function start() {
    const id = ++seq;
    params = parseParams(readSearch());
    retryLoad = false;
    creating = false;
    state = { ...state, range: params.range, message: "", site: null, sites: [] };
    if (!params.canister) {
      emit({ html: renderError(NO_CANISTER), busy: false, signedIn: false, principal: null });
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
          emit({ html: renderEmpty("No public sites yet. Sign in to see your sites."), busy: false });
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
    setSearch(toSearch({ canister: params.canister, site: state.site, range: state.range }));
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
    async signIn() {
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
