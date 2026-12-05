// @ts-check
// Dashboard logic without any DOM: dependencies come in, `render(state)` goes out.
import { CUSTOM_RANGE, MAX_CUSTOM_DAYS, RANGES, isoOfDay, parseParams, rangeDays, seriesKind } from "./range.js";
import { ZONES } from "./zone.js";
import { parseRoute, sitePath } from "./routes.js";
import { SORTS, DEFAULT_SORT, overviewRange, summarize, filterSites, sortSites } from "./overview.js";
import { renderCanisterStatus } from "./canister-status.js";
import { renderSitesHeader, renderSiteGrid, renderSitesLoading } from "./site-cards.js";
import { METRICS } from "./metrics.js";
import { renderLoading, renderError } from "./panels.js";
import { renderGround } from "./ground.js";
import { renderNotice, renderNotOwner, renderCreateSite, renderWaiting, hasData, RETENTION_DAYS, POLL_MS } from "./onboarding.js";
import { topOfDay } from "./spikes.js";
import { html } from "../ui/html.js";
import { validateCreate } from "../lib/validate.ts";

export const LIVE_MS = 30000;
export const REALTIME_MS = 30000;

const customDates = (range, { from, to }) =>
  range === CUSTOM_RANGE.id ? { from: isoOfDay(from), to: isoOfDay(to) } : {};

const REALTIME_NOTE = "The lists show all of today (UTC), not only the last 30 minutes.";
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
/**
 * @param {{
 *   createClient: (options: { canisterId: string, identity?: import("./types.js").Identity | null, host?: string, actor?: any }) => import("./types.js").Client, // any: test fakes pass an actor
 *   createAuth: () => Promise<import("./types.js").Auth>,
 *   search?: string | (() => string),
 *   pathname?: string | (() => string),
 *   canisterId?: string | null, setUrl: (url: string) => void, navigate: (url: string) => void,
 *   todayDay: () => number, render: (state: any) => void, // any: State is typed in a later task
 *   trackerUrl?: string, location?: { protocol: string, host: string } | null,
 *   setTimer?: (fn: () => void, ms: number) => any, // any: a number in browsers, an object in node
 *   clearTimer?: (id: any) => void, // any: same as setTimer
 *   isVisible?: () => boolean, now?: () => number
 * }} options
 */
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
  location = null,
  setTimer = globalThis.setTimeout,
  clearTimer = globalThis.clearTimeout,
  isVisible = () => true,
  now = () => Date.now(),
}) {
  const readSearch = typeof search === "function" ? search : () => search;
  const readPath = typeof pathname === "function" ? pathname : () => pathname;
  let params = parseParams(readSearch());
  let custom = { from: params.from, to: params.to };
  let route = parseRoute(readPath());
  let auth = null;
  let client = null;
  let seq = 0;
  let retryLoad = false;
  let isOwner = false; // true only when listSites() succeeded while signed in
  let creating = false; // the create-first-site form is open
  let submitting = false;
  let query = "";
  let sort = DEFAULT_SORT;
  let sitesView = null; // { summary, link } once the overview has arrived
  let state = {
    html: html``,
    sites: [],
    site: null,
    range: params.range,
    from: null,
    to: null,
    zone: params.tz,
    metric: params.metric,
    stats: null,
    previous: null,
    hours: null,
    realtime: null,
    live: null,
    signedIn: false,
    principal: null,
    busy: true,
    message: "",
    grid: null,
    loading: false,
    baseline: null,
  };
  let session = 0; // counts start() runs
  let baselineSite = null; // the site whose baseline call was made on this page
  const topCache = new Map();

  let timer = null;
  const stopTimer = () => {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  };
  // Live count and Realtime refresh: own timers, never touch `seq`.
  let liveTimer = null;
  let liveToken = 0;
  let realtimeTimer = null;
  let realtimeToken = 0;
  const stopLive = () => {
    liveToken++;
    if (liveTimer !== null) {
      clearTimer(liveTimer);
      liveTimer = null;
    }
  };
  const stopRealtime = () => {
    realtimeToken++;
    if (realtimeTimer !== null) {
      clearTimer(realtimeTimer);
      realtimeTimer = null;
    }
  };
  const stopRefresh = () => {
    stopLive();
    stopRealtime();
  };
  async function fetchLive() {
    const token = liveToken;
    const site = state.site;
    if (!site || !client) return;
    let live = null;
    try {
      const n = Number(await client.live(site));
      live = Number.isFinite(n) ? n : null;
    } catch {
      live = null;
    }
    if (token !== liveToken || site !== state.site) return;
    emit({ live });
  }
  function scheduleLive() {
    liveTimer = setTimer(async () => {
      liveTimer = null;
      const token = liveToken;
      if (isVisible()) await fetchLive();
      if (token === liveToken && liveTimer === null) scheduleLive();
    }, LIVE_MS);
  }
  function startLive(now) {
    stopLive();
    if (!state.site || !client) return;
    if (now) fetchLive();
    scheduleLive();
  }
  function scheduleRealtime() {
    realtimeTimer = setTimer(async () => {
      realtimeTimer = null;
      const token = realtimeToken;
      const site = state.site;
      if (isVisible()) {
        try {
          const realtime = await client.realtime(site);
          if (token === realtimeToken && String(state.html) !== "" && state.range === "realtime") emit({ realtime });
        } catch {
          // keep the last data
        }
      }
      if (token === realtimeToken && realtimeTimer === null) scheduleRealtime();
    }, REALTIME_MS);
  }
  const retentionStats = (site) =>
    client.stats(site, todayDay() - (RETENTION_DAYS - 1), todayDay());
  function loadBaseline(site) {
    if (baselineSite === site) return;
    baselineSite = site;
    const mine = session;
    Promise.resolve()
      .then(() => retentionStats(site))
      .then(
        (stats) => {
          if (mine !== session || site !== state.site) return;
          if (stats && Array.isArray(stats.days)) emit({ baseline: stats.days });
        },
        () => {},
      );
  }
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
    // `stats` and `previous` are set only together with the report; any new html clears it.
    state = { ...state, ...("html" in patch ? { stats: null, previous: null, hours: null, realtime: null, grid: null, loading: false } : {}), ...patch };
    render({ ...state, sites: [...state.sites] });
  };

  // Missing site and not-public (when signed out) are notices; not authorized as a signed-in non-owner is not-owner; the rest is an error.
  const noSiteHtml = () => {
    const href = sitePath(null, { canister: params.canister ?? undefined });
    return renderNotice({ text: NO_SITE, action: { label: "Show all sites", href } });
  };

  const failureHtml = (error) => {
    const text = String((error && error.message) || error || "");
    if (/unknown site/i.test(text)) return noSiteHtml();
    if (/not authorized/i.test(text)) {
      if (!state.signedIn) return renderNotice({ text: NOT_PUBLIC, action: SIGN_IN });
      if (!isOwner) return renderNotOwner({ principal: state.principal, canisterId });
    }
    return renderError(errorMessage(error));
  };

  const gridHtml = () =>
    renderSiteGrid({
      sites: sortSites(filterSites(sitesView.summary.sites, query), sort),
      all: sitesView.summary.sites.length >= 2 ? sitesView.summary.all : null,
      query,
      link: sitesView.link,
    });
  let statusHtml = html``;
  const wrap = (inner) => html`<div class="sites" data-sites>${inner}</div>`;

  async function showSites(id, ids, link, canister) {
    sitesView = null;
    statusHtml = html``;
    const owner = state.signedIn;
    const head = renderSitesHeader({ query, sort, owner, canister, single: ids.length === 1 });
    emit({ html: wrap(html`${head}${renderSitesLoading({ ids })}`), busy: false });
    try {
      const { fromHour, toHour } = overviewRange(now());
      // Only an owner reaches this path signed in; a failed resources call just drops the block.
      const status =
        owner && typeof client.resources === "function"
          ? Promise.resolve().then(() => client.resources()).then((r) => r ?? null, () => null)
          : Promise.resolve(null);
      const [entries, resources] = await Promise.all([client.overview(fromHour, toHour), status]);
      if (id !== seq) return;
      statusHtml = resources ? renderCanisterStatus(resources) : html``;
      sitesView = { summary: summarize(entries, toHour), link };
      emit({ html: wrap(html`${renderSitesHeader({ query, sort, owner, canister, single: ids.length === 1 })}${gridHtml()}${statusHtml}`), busy: false });
    } catch (error) {
      if (id !== seq) return;
      emit({ html: renderError(errorMessage(error)), busy: false });
    }
  }

  const sitesWith = (sites, site) => (site && !sites.includes(site) ? [...sites, site] : sites);

  async function load() {
    stopTimer();
    stopRealtime();
    const id = ++seq;
    const { site, range } = state;
    try {
      const today = todayDay();
      const { from, to } = rangeDays(range, today, custom);
      const kind = seriesKind(range, { from, to, today });
      // A report on screen stays (dimmed by the view) while the new range loads.
      emit({ from, to, ...(state.stats !== null ? { loading: true, previous: null } : { html: renderLoading() }) });
      const span = to - from + 1;
      const [stats, extra, previous] = await Promise.all([
        client.stats(site, from, to),
        kind === "hour"
          ? client.hourly(site, from * 24, from * 24 + 23)
          : range === "realtime"
            ? client.realtime(site)
            : null,
        // The period just before the shown one; its failure only drops the comparison.
        range === "realtime"
          ? null
          : Promise.resolve()
              .then(() => client.stats(site, from - span, from - 1))
              .then((p) => p ?? null, () => null),
      ]);
      if (id !== seq) return;
      if (!hasData(stats) && isOwner) {
        const wide = await retentionStats(site);
        if (id !== seq) return;
        if (!hasData(wide)) {
          emit({
            html: renderWaiting({ site, canisterId, trackerUrl, location }),
            busy: false,
          });
          schedule();
          return;
        }
      }
      emit({
        html: renderGround(stats, range === "realtime" ? { note: REALTIME_NOTE } : {}),
        stats,
        previous,
        hours: kind === "hour" ? extra : null,
        realtime: range === "realtime" ? extra : null,
        busy: false,
      });
      if (range === "realtime") scheduleRealtime();
      if (kind === "day") loadBaseline(site);
    } catch (error) {
      if (id !== seq) return;
      if (state.signedIn && !isOwner && /not authorized/i.test(String((error && error.message) || error || ""))) {
        retryLoad = false;
      }
      emit({ html: failureHtml(error), busy: false });
    }
  }

  async function start() {
    stopTimer();
    stopRefresh();
    const id = ++seq;
    session++;
    baselineSite = null;
    const search = readSearch();
    params = parseParams(search);
    custom = { from: params.from, to: params.to };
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
      ...customDates(params.range, custom),
      metric: query.get("metric") === params.metric ? params.metric : undefined,
      tz: query.get("tz") === params.tz ? params.tz : undefined,
    };
    retryLoad = false;
    isOwner = false;
    sitesView = null;
    creating = false;
    state = { ...state, range: params.range, from: null, to: null, zone: params.tz, metric: params.metric, message: "", site: null, sites: [], live: null, baseline: null };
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
        if (signedIn) {
          const listed = await client.listSites();
          if (id !== seq) return;
          ids = listed.map((s) => s.id);
          isOwner = true;
        } else {
          ids = await client.listPublicSites();
        }
      } catch (error) {
        if (id !== seq) return;
        if (route.name !== "site") {
          const failed =
            signedIn && /not an owner/i.test(String(error && error.message))
              ? renderNotOwner({ principal, canisterId })
              : renderError(errorMessage(error));
          emit({ html: failed, busy: false });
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
          await showSites(id, ids, carried, canister);
        }
        return;
      }
      const site = route.site;
      // An owner can read every site, so a listed set without this one means it does not exist.
      if (signedIn && isOwner && !ids.includes(site)) {
        state = { ...state, sites: ids };
        retryLoad = false;
        emit({ html: noSiteHtml(), busy: false });
        return;
      }
      state = { ...state, sites: sitesWith(ids, site), site };
      retryLoad = true;
      startLive(true);
      await load();
    } catch (error) {
      if (id !== seq) return;
      emit({ html: renderError(errorMessage(error)), busy: false });
    }
  }

  function pathForSite(site) {
    return sitePath(site, {
      canister: params.canister ?? undefined,
      range: state.range,
      ...customDates(state.range, custom),
      metric: state.metric,
      tz: state.zone,
    });
  }

  function writeUrl() {
    setUrl(pathForSite(state.site));
  }

  return {
    start,
    retry() {
      return retryLoad ? load() : start();
    },
    selectSite(site) {
      if (!canisterId || !site || site === state.site) return Promise.resolve();
      stopTimer();
      stopRefresh();
      seq++;
      navigate(pathForSite(site));
      return Promise.resolve();
    },
    setQuery(text) {
      query = String(text ?? "");
      if (sitesView) emit({ grid: gridHtml() });
    },
    setSort(id) {
      if (!SORTS.some((x) => x.id === id)) return;
      sort = id;
      if (sitesView) emit({ grid: gridHtml() });
    },
    selectMetric(id) {
      if (!METRICS.some((m) => m.id === id) || id === state.metric) return;
      state = { ...state, metric: id };
      if (canisterId) writeUrl();
      emit();
    },
    selectRange(range) {
      if (!canisterId || range === state.range || !state.site || !RANGES.some((preset) => preset.id === range)) return Promise.resolve();
      stopRefresh();
      state = { ...state, range, message: "" };
      writeUrl();
      startLive(false);
      return load();
    },
    async selectCustomRange(fromDay, toDay) {
      if (!canisterId || !state.site || !Number.isInteger(fromDay) || !Number.isInteger(toDay)) return;
      const today = todayDay();
      if (fromDay > toDay || toDay > today || fromDay < today - (MAX_CUSTOM_DAYS - 1)) return;
      if (state.range === CUSTOM_RANGE.id && fromDay === custom.from && toDay === custom.to) return;
      stopRealtime();
      custom = { from: fromDay, to: toDay };
      state = { ...state, range: CUSTOM_RANGE.id, message: "" };
      writeUrl();
      return load();
    },
    selectZone(zone) {
      if (!ZONES.includes(zone) || zone === state.zone) return;
      state = { ...state, zone };
      writeUrl();
      emit();
    },
    async dayTop(day) {
      const site = state.site;
      if (!site || !client) return null;
      const key = `${site}|${day}`;
      const cacheable = day < todayDay();
      if (cacheable && topCache.has(key)) return topCache.get(key);
      try {
        const top = topOfDay(await client.stats(site, day, day));
        if (cacheable) topCache.set(key, top);
        return top;
      } catch {
        return null;
      }
    },
    refreshLive() {
      if (!state.site || !client || !isVisible()) return Promise.resolve();
      return fetchLive();
    },
    async createSite(idText, originsText) {
      if (!creating || submitting || !state.signedIn || !client) {
        return { error: "No site form is open." };
      }
      // validateCreate returns { error } or { id, origins }; `error` tells them apart.
      const v = /** @type {{ error?: string, id: string, origins: string[] }} */ (validateCreate(idText, originsText, []));
      const form = { id: idText, origins: originsText };
      if (v.error) {
        emit({ html: renderCreateSite({ error: v.error, ...form }) });
        return { error: v.error };
      }
      stopTimer();
      stopRefresh();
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
      stopRefresh();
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
      stopRefresh();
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
