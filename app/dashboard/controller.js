// @ts-check
// Dashboard logic without any DOM: dependencies come in, `render(state)` goes out.
import {
  CUSTOM_RANGE,
  MAX_CUSTOM_DAYS,
  NOTE_RANGE,
  RANGES,
  isoOfDay,
  noteDays,
  parseDay,
  parseParams,
  rangeDays,
  seriesKind,
} from "@cloud-engine-analytics/shared/range.js";
import { ZONES } from "./zone.js";
import { parseRoute, sitePath } from "@cloud-engine-analytics/shared/routes.js";
import { SORTS, DEFAULT_SORT, overviewRange, summarize, filterSites, sortSites } from "./overview.js";
import { renderCanisterStatus } from "./canister-status.js";
import { renderSitesHeader, renderSiteGrid, renderSitesLoading } from "./site-cards.js";
import { METRICS } from "@cloud-engine-analytics/shared/metrics.js";
import { renderLoading, renderError } from "./panels.js";
import { renderGround } from "./ground.js";
import {
  renderNotice,
  renderNotOwner,
  renderCreateSite,
  renderWaiting,
  hasData,
  RETENTION_DAYS,
  POLL_MS,
} from "./onboarding.js";
import { topOfDay } from "./spikes.js";
import { html } from "@cloud-engine-analytics/shared/ui/html.js";
import { validateCreate } from "../lib/validate.ts";

export const LIVE_MS = 30000;
export const REALTIME_MS = 30000;

/**
 * @param {string} range
 * @param {{ from: number | null, to: number | null }} custom
 */
const customDates = (range, { from, to }) =>
  // the custom dates are set whenever the range is custom
  range === CUSTOM_RANGE.id
    ? { from: isoOfDay(/** @type {number} */ (from)), to: isoOfDay(/** @type {number} */ (to)) }
    : {};

const REALTIME_NOTE = "The lists show all of today (UTC), not only the last 30 minutes.";
const NO_CANISTER =
  "This app does not know its analytics canister. Build it with ANALYTICS_CANISTER_ID, deploy it with icp deploy next to the analytics canister, or add ?canister=<canister-id> to the address for development.";
const NOT_PUBLIC = "This site is not public. Sign in as an owner to see it.";
const NO_PAGE = "This page does not exist.";
const NO_SITE = "There is no site with this ID.";
const NOTES_NOT_ALLOWED = "This browser does not allow notes to be saved.";
const NOT_OWNER_NOTES = "Only owners can change notes.";
/** @type {NoteStore} */
const DEFAULT_NOTES = {
  list: () => Promise.resolve([]),
  save: () => Promise.reject(new Error(NOTES_NOT_ALLOWED)),
};
const SIGN_IN = { label: "Sign in", action: "sign-in" };

/** @param {unknown} error */
export function errorMessage(error) {
  const text = String(
    (error && /** @type {{ message?: unknown }} */ (error).message) || error || "Something went wrong.",
  );
  if (/not authorized/i.test(text)) return NOT_PUBLIC;
  if (/unknown site/i.test(text)) return NO_SITE;
  return text;
}

/** @typedef {import("./types.js").Client} Client */
/** @typedef {import("./types.js").Auth} Auth */
/** @typedef {import("./types.js").Stats} Stats */
/** @typedef {import("./types.js").DayRow} DayRow */
/** @typedef {import("./types.js").HourRow} HourRow */
/** @typedef {import("./types.js").Realtime} Realtime */
/** @typedef {import("@cloud-engine-analytics/shared/ui/html.js").Html} Html */
/** @typedef {{ day: number, text: string }} Note */
/** @typedef {{ list: (site: string) => Promise<Note[]>, save: (site: string, day: number, text: string) => Promise<Note[]> }} NoteStore */

/**
 * The object passed to `render`.
 * @typedef {{
 *   html: Html,
 *   sites: string[],
 *   site: string | null,
 *   range: string,
 *   day: number | null,
 *   from: number | null,
 *   to: number | null,
 *   zone: string,
 *   metric: string,
 *   stats: Stats | null,
 *   previous: Stats | null,
 *   hours: HourRow[] | null,
 *   realtime: Realtime | null,
 *   live: number | null,
 *   signedIn: boolean,
 *   principal: string | null,
 *   busy: boolean,
 *   message: string,
 *   grid: Html | null,
 *   loading: boolean,
 *   baseline: DayRow[] | null,
 *   owner: boolean,
 *   notes: Note[],
 *   noteError: string,
 * }} State
 */

/**
 * The object createController returns.
 * @typedef {{
 *   start: () => Promise<void>,
 *   retry: () => Promise<void>,
 *   selectSite: (site: string) => Promise<void>,
 *   setQuery: (text: unknown) => void,
 *   setSort: (id: string) => void,
 *   selectMetric: (id: string) => void,
 *   selectRange: (range: string) => Promise<void>,
 *   selectCustomRange: (fromDay: number | null, toDay: number | null) => Promise<void>,
 *   selectZone: (zone: string) => void,
 *   dayTop: (day: number) => Promise<{ source: string | null, page: string | null } | null>,
 *   refreshLive: () => Promise<void>,
 *   createSite: (idText: string, originsText: string) => Promise<{ error?: string, id?: string }>,
 *   signIn: () => Promise<void>,
 *   signOut: () => Promise<void>,
 *   saveNote: (day: number, text: string) => Promise<{ error?: string }>,
 * }} Controller
 */

/**
 * The dependencies of createController. A timer handle is `unknown`: a number
 * in browsers, an object in node and in the test fakes.
 * @typedef {{
 *   createClient: (options: { canisterId: string, identity?: import("./types.js").Identity | null, host?: string, actor?: any }) => Client, // any: test fakes pass an actor
 *   createAuth: () => Promise<Auth>,
 *   search?: string | (() => string),
 *   pathname?: string | (() => string),
 *   canisterId?: string | null,
 *   setUrl: (url: string) => void,
 *   navigate: (url: string) => void,
 *   todayDay: () => number,
 *   render: (state: State) => void,
 *   trackerUrl?: string,
 *   location?: { protocol: string, host: string } | null,
 *   setTimer?: (fn: () => void, ms: number) => unknown,
 *   clearTimer?: (id: any) => void, // any: takes the handle setTimer returned, whatever its type
 *   isVisible?: () => boolean,
 *   now?: () => number,
 *   notes?: NoteStore,
 * }} ControllerOptions
 */

// `search` and `pathname` are the current address parts, or functions that
// return them (Retry re-reads the address). `setUrl` rewrites the address
// without a new page, `navigate` goes to another page.
/**
 * @param {ControllerOptions} options
 * @returns {Controller}
 */
export function createController({
  createClient,
  createAuth,
  search,
  pathname = "/",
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
  notes = DEFAULT_NOTES,
}) {
  const readSearch = typeof search === "function" ? search : () => search;
  const readPath = typeof pathname === "function" ? pathname : () => pathname;
  let params = parseParams(readSearch());
  let custom = { from: params.from, to: params.to };
  let route = parseRoute(readPath(), readSearch());
  // Both are set by start() before anything reads them.
  let auth = /** @type {Auth} */ (/** @type {unknown} */ (null));
  let client = /** @type {Client & { resources?: () => Promise<any> }} */ (/** @type {unknown} */ (null)); // any: renderCanisterStatus takes the resources
  let seq = 0;
  let retryLoad = false;
  let isOwner = false; // true only when listSites() succeeded while signed in
  let creating = false; // the create-first-site form is open
  let submitting = false;
  let query = "";
  let sort = DEFAULT_SORT;
  /** @type {{ summary: ReturnType<typeof summarize>, link: import("./site-cards.js").Link } | null} */
  let sitesView = null; // { summary, link } once the overview has arrived
  /** @type {State} */
  let state = {
    html: html``,
    sites: [],
    site: null,
    range: params.range,
    day: params.range === NOTE_RANGE ? parseDay(readSearch()) : null,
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
    owner: false,
    notes: [],
    noteError: "",
  };
  let session = 0; // counts start() runs
  /** @type {string | null} */
  let baselineSite = null; // the site whose baseline call was made on this page
  const topCache = new Map();

  /** @type {unknown} */
  let timer = null;
  const stopTimer = () => {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  };
  // Live count and Realtime refresh: own timers, never touch `seq`.
  /** @type {unknown} */
  let liveTimer = null;
  let liveToken = 0;
  /** @type {unknown} */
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
  /** @param {boolean} now */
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
      const site = /** @type {string} */ (state.site); // a site is open while Realtime refreshes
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
  /** @param {string} site */
  const retentionStats = (site) => client.stats(site, todayDay() - (RETENTION_DAYS - 1), todayDay());
  /** @param {string} site */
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
    const site = /** @type {string} */ (state.site); // a site is open while waiting for data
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

  /** @param {Partial<State>} [patch] */
  const emit = (patch = {}) => {
    // `stats` and `previous` are set only together with the report; any new html clears it.
    state = {
      ...state,
      ...("html" in patch
        ? { stats: null, previous: null, hours: null, realtime: null, grid: null, loading: false }
        : {}),
      ...patch,
    };
    render({ ...state, sites: [...state.sites] });
  };

  // Missing site and not-public (when signed out) are notices; not authorized as a signed-in non-owner is not-owner; the rest is an error.
  const noSiteHtml = () => {
    const href = sitePath(null, { canister: params.canister ?? undefined });
    return renderNotice({ text: NO_SITE, action: { label: "Show all sites", href } });
  };

  /** @param {unknown} error */
  const failureHtml = (error) => {
    const text = String((error && /** @type {{ message?: unknown }} */ (error).message) || error || "");
    if (/unknown site/i.test(text)) return noSiteHtml();
    if (/not authorized/i.test(text)) {
      if (!state.signedIn) return renderNotice({ text: NOT_PUBLIC, action: SIGN_IN });
      if (!isOwner) return renderNotOwner({ principal: state.principal, canisterId });
    }
    return renderError(errorMessage(error));
  };

  const gridHtml = () => {
    const view = /** @type {NonNullable<typeof sitesView>} */ (sitesView); // only called once the overview has arrived
    return renderSiteGrid({
      sites: sortSites(filterSites(view.summary.sites, query), sort),
      all: view.summary.sites.length >= 2 ? view.summary.all : null,
      query,
      link: view.link,
    });
  };
  let statusHtml = html``;
  /** @param {Html} inner */
  const wrap = (inner) => html`<div class="sites" data-sites>${inner}</div>`;

  /**
   * @param {number} id
   * @param {string[]} ids
   * @param {import("./site-cards.js").Link} link
   * @param {string | undefined} canister
   */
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
          ? Promise.resolve()
              .then(() => /** @type {() => Promise<any>} */ (client.resources)())
              .then(
                (r) => r ?? null,
                () => null,
              )
          : Promise.resolve(null);
      const [entries, resources] = await Promise.all([client.overview(fromHour, toHour), status]);
      if (id !== seq) return;
      statusHtml = resources ? renderCanisterStatus(resources) : html``;
      sitesView = { summary: summarize(entries, toHour), link };
      emit({
        html: wrap(
          html`${renderSitesHeader({ query, sort, owner, canister, single: ids.length === 1 })}${gridHtml()}${statusHtml}`,
        ),
        busy: false,
      });
    } catch (error) {
      if (id !== seq) return;
      emit({ html: renderError(errorMessage(error)), busy: false });
    }
  }

  /**
   * @param {string[]} sites
   * @param {string} site
   */
  const sitesWith = (sites, site) => (site && !sites.includes(site) ? [...sites, site] : sites);

  async function load() {
    stopTimer();
    stopRealtime();
    const id = ++seq;
    const { range } = state;
    const site = /** @type {string} */ (state.site); // load runs only with a site open
    try {
      const today = todayDay();
      const { from, to } =
        range === NOTE_RANGE
          ? noteDays(/** @type {number} */ (state.day)) // the note range always has a day
          : rangeDays(range, today, /** @type {{ from: number, to: number }} */ (custom)); // custom is set for the custom range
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
        range === "realtime" || range === NOTE_RANGE
          ? null
          : Promise.resolve()
              .then(() => client.stats(site, from - span, from - 1))
              .then(
                (p) => p ?? null,
                () => null,
              ),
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
        hours: kind === "hour" ? /** @type {HourRow[]} */ (extra) : null,
        realtime: range === "realtime" ? /** @type {Realtime} */ (extra) : null,
        busy: false,
      });
      if (range === "realtime") scheduleRealtime();
      if (kind === "day") loadBaseline(site);
    } catch (error) {
      if (id !== seq) return;
      if (
        state.signedIn &&
        !isOwner &&
        /not authorized/i.test(String((error && /** @type {{ message?: unknown }} */ (error).message) || error || ""))
      ) {
        retryLoad = false;
      }
      emit({ html: failureHtml(error), busy: false });
    }
  }

  async function start() {
    stopTimer();
    stopRefresh();
    const id = ++seq;
    const started = ++session;
    baselineSite = null;
    let search = readSearch();
    route = parseRoute(readPath(), search);
    if (route.name === "legacy") {
      const to = route.to;
      setUrl(to);
      const at = new URL(to, "https://app.invalid");
      search = at.search;
      const next = parseRoute(at.pathname, search);
      route = next.name === "legacy" ? { name: "unknown" } : next;
    }
    params = parseParams(search);
    custom = { from: params.from, to: params.to };
    const canister = params.canister ?? undefined;
    // Carried into the site links only when they are in the address.
    const query = new URLSearchParams(search);
    const carried = {
      canister,
      range: query.get("range") === params.range && params.range !== NOTE_RANGE ? params.range : undefined,
      ...customDates(params.range, custom),
      metric: query.get("metric") === params.metric ? params.metric : undefined,
      tz: query.get("tz") === params.tz ? params.tz : undefined,
    };
    retryLoad = false;
    isOwner = false;
    sitesView = null;
    creating = false;
    state = {
      ...state,
      range: params.range,
      day: params.range === NOTE_RANGE ? parseDay(search) : null,
      from: null,
      to: null,
      zone: params.tz,
      metric: params.metric,
      message: "",
      site: null,
      sites: [],
      live: null,
      baseline: null,
      owner: false,
      notes: [],
      noteError: "",
    };
    if (route.name === "unknown") {
      emit({
        html: renderNotice({ text: NO_PAGE, action: { label: "Show all sites", href: sitePath(null, { canister }) } }),
        busy: false,
        signedIn: false,
        principal: null,
      });
      return;
    }
    if (!canisterId) {
      emit({
        html: renderNotice({ text: NO_CANISTER, action: { label: "Read the docs", href: "/docs/index.html" } }),
        busy: false,
        signedIn: false,
        principal: null,
      });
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
      /** @type {string[]} */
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
            signedIn && /not an owner/i.test(String(error && /** @type {{ message?: unknown }} */ (error).message))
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
            emit({
              html: renderNotice({ text: "No public sites yet. Sign in to see your sites.", action: SIGN_IN }),
              busy: false,
            });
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
      /** @type {Note[]} */
      let siteNotes = [];
      try {
        const listed = await notes.list(site);
        if (Array.isArray(listed)) siteNotes = listed;
      } catch {
        siteNotes = [];
      }
      if (id !== seq) return;
      state = { ...state, notes: siteNotes };
      retryLoad = true;
      startLive(true);
      await load();
    } catch (error) {
      if (id !== seq) return;
      emit({ html: renderError(errorMessage(error)), busy: false });
    } finally {
      if (started === session && isOwner) emit({ owner: true });
    }
  }

  /** @param {string | null} site */
  function pathForSite(site) {
    return sitePath(site, {
      canister: params.canister ?? undefined,
      range: state.range,
      ...customDates(state.range, custom),
      metric: state.metric,
      tz: state.zone,
      ...(state.range === NOTE_RANGE ? { day: state.day } : {}),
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
    /** @param {string} site */
    selectSite(site) {
      if (!canisterId || !site || site === state.site) return Promise.resolve();
      stopTimer();
      stopRefresh();
      seq++;
      navigate(pathForSite(site));
      return Promise.resolve();
    },
    /** @param {unknown} text */
    setQuery(text) {
      query = String(text ?? "");
      if (sitesView) emit({ grid: gridHtml() });
    },
    /** @param {string} id */
    setSort(id) {
      if (!SORTS.some((x) => x.id === id)) return;
      sort = id;
      if (sitesView) emit({ grid: gridHtml() });
    },
    /** @param {string} id */
    selectMetric(id) {
      if (!METRICS.some((m) => m.id === id) || id === state.metric) return;
      state = { ...state, metric: id };
      if (canisterId) writeUrl();
      emit();
    },
    /** @param {string} range */
    selectRange(range) {
      if (!canisterId || range === state.range || !state.site || !RANGES.some((preset) => preset.id === range))
        return Promise.resolve();
      stopRefresh();
      state = { ...state, range, day: null, message: "" };
      writeUrl();
      startLive(false);
      return load();
    },
    /**
     * @param {number | null} fromInput
     * @param {number | null} toInput
     */
    async selectCustomRange(fromInput, toInput) {
      if (!canisterId || !state.site || !Number.isInteger(fromInput) || !Number.isInteger(toInput)) return;
      // both are integers here
      const fromDay = /** @type {number} */ (fromInput);
      const toDay = /** @type {number} */ (toInput);
      const today = todayDay();
      if (fromDay > toDay || toDay > today || fromDay < today - (MAX_CUSTOM_DAYS - 1)) return;
      if (state.range === CUSTOM_RANGE.id && fromDay === custom.from && toDay === custom.to) return;
      stopRealtime();
      custom = { from: fromDay, to: toDay };
      state = { ...state, range: CUSTOM_RANGE.id, day: null, message: "" };
      writeUrl();
      return load();
    },
    /** @param {string} zone */
    selectZone(zone) {
      if (!ZONES.includes(zone) || zone === state.zone) return;
      state = { ...state, zone };
      writeUrl();
      emit();
    },
    /** @param {number} day */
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
    /**
     * @param {string} idText
     * @param {string} originsText
     */
    async createSite(idText, originsText) {
      if (!creating || submitting || !state.signedIn || !client) {
        return { error: "No site form is open." };
      }
      // validateCreate returns { error } or { id, origins }; `error` tells them apart.
      const v = /** @type {{ error?: string, id: string, origins: string[] }} */ (
        validateCreate(idText, originsText, [])
      );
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
    /**
     * @param {number} day
     * @param {string} text
     */
    async saveNote(day, text) {
      const site = state.site;
      if (!site || !state.owner) return { error: NOT_OWNER_NOTES };
      const mine = session;
      try {
        const saved = await notes.save(site, day, text);
        if (mine !== session || site !== state.site) return {};
        emit({ notes: saved, noteError: "" });
        return {};
      } catch (error) {
        if (mine !== session || site !== state.site) return {};
        const message = /** @type {Error} */ (error).message;
        emit({ noteError: message });
        return { error: message };
      }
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
