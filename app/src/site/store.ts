import {
  type Compare,
  type ComparedPeriod,
  compareParam,
  hourTotals,
  previousPeriod,
  readCompare,
} from "../lib/changes.ts";
import {
  errorMessage,
  FILTER_RANGE_TOO_LARGE,
  isNotAuthorized,
  isNotOwner,
  isUnknownSite,
  NO_SITE,
  NOT_PUBLIC,
} from "../lib/errors.ts";
import { readFilters, removeFilter, setFilter, withFilters } from "../lib/filters.ts";
import { createNoteStore, type NoteStorage } from "../lib/notes.ts";
import {
  CUSTOM_RANGE,
  type Filter,
  type FilterDimension,
  type FullClient,
  type HourRow,
  isoOfDay,
  MAX_CUSTOM_DAYS,
  METRICS,
  NOTE_RANGE,
  noteDays,
  parseDay,
  parseParams,
  RANGES,
  type Realtime,
  rangeDays,
  seriesKind,
  sitePath,
} from "../lib/shared.ts";
import { dayHours, filteredHoursToUtc, siteToday, UTC_SITE_ZONE } from "../lib/site-zone.ts";
import { keepsRecut, wantsRecut } from "../lib/recut.ts";
import { topOfDay } from "../lib/spikes.ts";
import { ZONES } from "../lib/zone.ts";
import type {
  ChartView,
  EventPropsState,
  FunnelsState,
  GoalsState,
  Note,
  SiteActions,
  SiteState,
  SiteStats,
} from "./types.ts";

export const LIVE_MS = 30000;
export const REALTIME_MS = 30000;
export const POLL_MS = 5000;
export const POLL_FAST_FOR_MS = 300000;
export const POLL_SLOW_MS = 60000;
export const RETENTION_DAYS = 396;

const RANGE_TOO_LARGE = /range too large for a filter/i;

const formatError = (error: unknown): string =>
  RANGE_TOO_LARGE.test(error instanceof Error ? error.message : String(error))
    ? FILTER_RANGE_TOO_LARGE
    : errorMessage(error);

const asSiteStats = (
  { hours: _h, firstDay: _f, partial: _p, ...rest }: Awaited<ReturnType<FullClient["filteredStats"]>>,
  from: number,
): SiteStats => ({ ...rest, from, eventDays: [], rejected: 0, engagement: [] });

type ComparisonData = Pick<SiteState, "previous" | "compared" | "previousRows" | "current">;
const NO_COMPARISON = { previous: null, compared: null, previousRows: null, current: null, previousUnread: false };

const daysChange = (p: ComparedPeriod & { kind: "days" }, stats: SiteStats): ComparisonData => ({
  previous: stats,
  compared: p,
  previousRows: { kind: p.kind, from: p.from, to: p.to, days: stats.days, durations: stats.durations },
  current: null,
});

const hoursChange = (
  p: ComparedPeriod & { kind: "hours" },
  prevHours: HourRow[],
  curHours: readonly HourRow[],
): ComparisonData => ({
  compared: p,
  previous: hourTotals(prevHours, p.prevFromHour, p.prevToHour),
  previousRows: { kind: "hours" as const, day: p.prevDay, fromHour: p.prevFromHour, hours: prevHours },
  current: hourTotals(curHours, p.fromHour, p.toHour),
});

const settled = <T>(fn: () => Promise<T> | T, fallback: T) =>
  Promise.resolve()
    .then(fn)
    .catch(() => fallback);

const IDLE_GOALS = { status: "idle", error: "", data: null, from: null } as const satisfies GoalsState;
const IDLE_EVENT_PROPS: EventPropsState = { ...IDLE_GOALS, event: null };
const LOADING_GOALS: GoalsState = { ...IDLE_GOALS, status: "loading" };
const NO_FUNNELS: FunnelsState = { ...IDLE_GOALS, list: null, listError: "", selected: null };
const EMPTY_DATA = {
  loading: false,
  failed: "",
  stats: null,
  filterInfo: null,
  ...NO_COMPARISON,
  hours: null,
  realtime: null,
  recut: false,
} as const;

export type SiteStoreOptions = {
  client: FullClient | null;
  site: string;
  canister: string | null;
  signedIn: boolean;
  search?: string | (() => string);
  setUrl?: (url: string) => void;
  navigate?: (url: string) => void;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (id: unknown) => void;
  isVisible?: () => boolean;
  storage?: NoteStorage | null;
};

export type SiteStore = SiteActions & {
  getState(): SiteState;
  subscribe(listener: () => void): () => void;
  actions: SiteActions;
  start(): Promise<void>;
  dispose(): void;
  refreshLive(): Promise<void>;
};

function hasData(
  stats: { total?: { views?: number }; days?: readonly unknown[]; events?: readonly unknown[] } | null | undefined,
): boolean {
  if (!stats) return false;
  return (stats.total?.views ?? 0) > 0 || (stats.days?.length ?? 0) > 0 || (stats.events?.length ?? 0) > 0;
}

function customDates(
  range: string,
  custom: { from: number | null; to: number | null },
): { from?: string; to?: string } {
  return range === CUSTOM_RANGE.id && custom.from !== null && custom.to !== null
    ? { from: isoOfDay(custom.from), to: isoOfDay(custom.to) }
    : {};
}

function sitesWith(sites: readonly string[], site: string): string[] {
  return site && !sites.includes(site) ? [...sites, site] : [...sites];
}

// The first view asks for these before the site zone is known.
const WARM_METHODS = ["stats", "filteredStats", "hourly", "realtime", "conversions", "funnel", "live"] as const;
type AnyQuery = (...args: unknown[]) => unknown;

export function createSiteStore({
  client: source,
  site,
  canister,
  signedIn,
  search = "",
  setUrl = () => {},
  navigate = setUrl,
  now = () => Date.now(),
  setTimer = (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimer = (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
  isVisible = () => true,
  storage = null,
}: SiteStoreOptions): SiteStore {
  const readSearch = typeof search === "function" ? search : () => search;
  const noteStore = createNoteStore(storage);

  const makeInitialState = (rawSearch: string): SiteState => {
    const p = parseParams(rawSearch);
    custom = { from: p.from, to: p.to };
    return {
      ...EMPTY_DATA,
      site,
      canister,
      range: p.range,
      compare: readCompare(rawSearch),
      day: p.range === NOTE_RANGE ? parseDay(rawSearch) : null,
      from: null,
      to: null,
      zone: p.tz === "utc" ? "utc" : "local",
      view: new URLSearchParams(rawSearch).get("view") === "hours" ? "hours" : "time",
      siteZone: UTC_SITE_ZONE,
      metric: p.metric,
      filters: readFilters(rawSearch),
      status: "loading",
      error: "",
      baseline: null,
      live: null,
      sites: [],
      owner: undefined,
      isPublic: null,
      notes: [],
      noteError: "",
      goals: IDLE_GOALS,
      eventProps: IDLE_EVENT_PROPS,
      funnels: NO_FUNNELS,
    };
  };

  // The queries that `start()` sends with the guess that the site zone is UTC, by method and arguments.
  // `null` after the first load, and when the guess is wrong.
  let warm: Map<string, Promise<unknown>> | null = null;
  const warmKey = (method: string, args: unknown[]) => JSON.stringify([method, args]);
  // The same client, but a query that `start()` sent before gives that answer, one time.
  const client: FullClient | null = source && Object.create(source);
  for (const method of WARM_METHODS) {
    if (!source || !client) break;
    (client as unknown as Record<string, AnyQuery>)[method] = (...args) => {
      const key = warmKey(method, args);
      const sent = warm?.get(key);
      if (!sent) return (source[method] as AnyQuery)(...args);
      warm?.delete(key);
      return sent;
    };
  }
  const ask = (method: (typeof WARM_METHODS)[number], ...args: unknown[]) => {
    if (!source || !warm) return;
    const answer = Promise.resolve().then(() => (source[method] as AnyQuery)(...args));
    // A reader of the answer gets the error. An answer that no one reads must not be an unhandled error.
    answer.catch(() => {});
    warm.set(warmKey(method, args), answer);
  };

  let custom: { from: number | null; to: number | null } = { from: null, to: null };
  let state: SiteState = makeInitialState(readSearch());
  // The funnel helpers load on start, so they stay out of the start bundle of the page.
  let funnelLib: typeof import("../lib/funnels.ts") | null = null;
  let wantedFunnel: string | null = null;

  const listeners = new Set<() => void>();
  let seq = 0;
  let propsSeq = 0;
  let funnelSeq = 0;
  let session = 0;
  let retryLoad = false;
  let isOwner = false;
  let baselineSite: string | null = null;
  const topCache = new Map<string, { source: string | null; page: string | null }>();

  let pollTimer: unknown = null;
  let waitingSince = 0;
  let liveTimer: unknown = null;
  let liveToken = 0;
  let realtimeTimer: unknown = null;
  let realtimeToken = 0;

  const notify = () => {
    for (const listener of [...listeners]) listener();
  };

  const emit = (patch: Partial<SiteState> = {}) => {
    state = { ...state, ...patch };
    notify();
  };

  const clear = (timer: unknown) => {
    if (timer !== null) clearTimer(timer);
    return null;
  };
  const stopPoll = () => {
    pollTimer = clear(pollTimer);
  };
  const stopLive = () => {
    liveToken++;
    liveTimer = clear(liveTimer);
  };
  const stopRealtime = () => {
    realtimeToken++;
    realtimeTimer = clear(realtimeTimer);
  };

  const stopRefresh = () => {
    stopLive();
    stopRealtime();
  };

  const currentToday = () => siteToday(state.siteZone, now());

  const retentionStats = (activeClient: FullClient) => {
    const today = currentToday();
    return activeClient.stats(site, today - (RETENTION_DAYS - 1), today);
  };

  async function fetchLive(): Promise<void> {
    if (!client) return;
    const token = liveToken;
    let live: number | null = null;
    try {
      const n = Number(await client.live(site));
      live = Number.isFinite(n) ? n : null;
    } catch {
      live = null;
    }
    if (token !== liveToken) return;
    emit({ live });
  }

  function scheduleLive(): void {
    liveTimer = setTimer(async () => {
      liveTimer = null;
      const token = liveToken;
      if (isVisible()) await fetchLive();
      if (token === liveToken && liveTimer === null) scheduleLive();
    }, LIVE_MS);
  }

  function startLive(immediate: boolean): void {
    stopLive();
    if (!client) return;
    if (immediate) void fetchLive();
    scheduleLive();
  }

  function scheduleRealtime(): void {
    if (!client) return;
    const activeClient = client;
    realtimeTimer = setTimer(async () => {
      realtimeTimer = null;
      const token = realtimeToken;
      if (isVisible()) {
        const today = currentToday();
        const [realtime, stats] = await Promise.allSettled([
          Promise.resolve().then(() => activeClient.realtime(site)),
          Promise.resolve().then(() => activeClient.stats(site, today, today)),
        ]);
        if (token === realtimeToken && state.status === "ready" && state.range === "realtime") {
          if (realtime.status === "fulfilled") emit({ realtime: realtime.value });
          if (stats.status === "fulfilled") emit({ stats: stats.value, from: today, to: today });
        }
      }
      if (token === realtimeToken && realtimeTimer === null) scheduleRealtime();
    }, REALTIME_MS);
  }

  function loadBaseline(): void {
    if (!client || baselineSite === site) return;
    const activeClient = client;
    baselineSite = site;
    const mine = session;
    Promise.resolve()
      .then(() => retentionStats(activeClient))
      .then(
        (stats) => {
          if (mine !== session) return;
          if (stats && Array.isArray(stats.days)) emit({ baseline: stats.days });
        },
        () => {},
      );
  }

  function schedulePoll(): void {
    const waited = now() - waitingSince;
    pollTimer = setTimer(
      () => {
        void check();
      },
      waited < POLL_FAST_FOR_MS ? POLL_MS : POLL_SLOW_MS,
    );
  }

  async function check(): Promise<void> {
    pollTimer = null;
    if (!client) return;
    if (!isVisible()) {
      schedulePoll();
      return;
    }
    const id = ++seq;
    let found = false;
    try {
      const today = currentToday();
      found = hasData(await client.stats(site, today - 1, today));
    } catch {
      found = false;
    }
    if (id !== seq) return;
    if (found) {
      await load();
      return;
    }
    schedulePoll();
  }

  function pathForSite(targetSite: string, filters: readonly Filter[] = []): string {
    const path = withFilters(
      sitePath(targetSite, {
        canister: canister ?? undefined,
        range: state.range,
        ...customDates(state.range, custom),
        metric: state.metric,
        tz: state.zone,
        ...(state.range === NOTE_RANGE ? { day: state.day } : {}),
      }),
      filters,
    );
    const reportPath =
      (targetSite === state.site && wantedFunnel && funnelLib?.withFunnel(path, state.funnels.selected)) || path;
    const compare = compareParam(state.compare);
    const viewPath = state.view === "hours" ? `${reportPath}&view=hours` : reportPath;
    return compare === null ? viewPath : `${viewPath}&compare=${encodeURIComponent(compare)}`;
  }

  function writeUrl(): void {
    setUrl(pathForSite(state.site, state.filters));
  }

  async function loadFiltered(
    activeClient: FullClient,
    id: number,
    filters: Filter[],
    range: string,
    kind: string,
    from: number,
    to: number,
    prevPeriod: ReturnType<typeof previousPeriod>,
    today: number,
  ): Promise<void> {
    const offsets = state.siteZone.offsets;
    const read = async (f: number, t: number) => {
      if (wantsRecut(state.siteZone, f, today)) {
        const r = await activeClient.filteredStats(site, f, t, filters, true);
        if (keepsRecut(f, r.firstDay)) return { result: r, recut: true };
      }
      return { result: await activeClient.filteredStats(site, f, t, filters), recut: false };
    };
    const { result, recut } = await read(from, to);
    if (id !== seq) return;
    const firstDay = result.firstDay;
    const shownFrom = firstDay === null ? from : Math.min(Math.max(from, firstDay), to);
    const hours = kind === "hour" ? filteredHoursToUtc(result.hours, from, offsets) : null;
    const stats = asSiteStats(result, shownFrom);
    const filterInfo = {
      firstDay,
      partial: result.partial,
      clipped: firstDay === null || firstDay > from || range === "12m",
    };
    let change: ComparisonData = NO_COMPARISON;
    if (prevPeriod && firstDay !== null) {
      const prevStart = prevPeriod.kind === "days" ? prevPeriod.from : prevPeriod.prevDay;
      if (prevStart >= firstDay) {
        try {
          if (prevPeriod.kind === "days") {
            const p = (await read(prevPeriod.from, prevPeriod.to)).result;
            if (p) change = daysChange(prevPeriod, asSiteStats(p, prevPeriod.from));
          } else {
            const p = (await read(prevStart, prevStart)).result;
            if (p) change = hoursChange(prevPeriod, filteredHoursToUtc(p.hours, prevStart, offsets), hours ?? []);
          }
        } catch {
          change = NO_COMPARISON;
        }
        if (id !== seq) return;
      }
    }
    emit({
      status: "ready",
      error: "",
      loading: false,
      from: shownFrom,
      stats,
      filterInfo,
      recut,
      ...change,
      hours,
      realtime: null,
    });
    if (kind === "day") loadBaseline();
  }

  function changeFilters(next: Filter[]): void {
    const same =
      next.length === state.filters.length &&
      next.every((f, i) => {
        const o = state.filters[i];
        return (
          o.dimension === f.dimension && o.keys.length === f.keys.length && o.keys.every((k, j) => k === f.keys[j])
        );
      });
    if (same) return;
    state = { ...state, filters: next };
    writeUrl();
    if (!client || state.range === "realtime") {
      notify();
      return;
    }
    void load();
  }

  function loadGoals(activeClient: FullClient, id: number, from: number, to: number, filters: Filter[]): void {
    Promise.resolve()
      .then(() => activeClient.conversions(site, from, to, filters))
      .then(
        (data) => {
          if (id !== seq) return;
          const goalsFrom = data.firstDay === null ? from : Math.max(from, data.firstDay);
          emit({ goals: { status: "ready", error: "", data, from: goalsFrom } });
        },
        (error) => {
          if (id !== seq) return;
          emit({ goals: { status: "error", error: formatError(error), data: null, from: null } });
        },
      );
  }

  function loadEventProps(event: string | null) {
    const id = ++propsSeq;
    const { from, to, filters, range } = state;
    const put = (patch: Partial<EventPropsState>) => emit({ eventProps: { ...IDLE_EVENT_PROPS, event, ...patch } });
    if (!client || event === null || range === "realtime" || from === null || to === null) return put({});
    put({ status: "loading" });
    client.eventProps(site, from, to, event.split(":", 1)[0], filters).then(
      (data) => id === propsSeq && put({ status: "ready", data, from: Math.max(from, data.firstDay ?? 0) }),
      (error) => id === propsSeq && put({ status: "error", error: formatError(error) }),
    );
  }

  function loadFunnel(selected = state.funnels.selected) {
    const id = ++funnelSeq;
    const { from, to, filters, range } = state;
    const put = (patch: Partial<FunnelsState>) =>
      emit({ funnels: { ...state.funnels, ...IDLE_GOALS, selected, ...patch } });
    if (!client || !selected || range === "realtime" || from === null || to === null) return put({});
    put({ status: "loading" });
    client.funnel(site, selected, from, to, filters).then(
      (data) => id === funnelSeq && put({ status: "ready", data, from: Math.max(from, data.firstDay ?? 0) }),
      (error) => id === funnelSeq && put({ status: "error", error: formatError(error) }),
    );
  }

  // The days of the report, in the site zone of the state.
  function period() {
    const { range, compare } = state;
    const offsets = state.siteZone.offsets;
    const today = currentToday();
    const { from, to } =
      range === NOTE_RANGE
        ? noteDays(state.day as number)
        : rangeDays(
            range,
            today,
            custom.from !== null && custom.to !== null ? { from: custom.from, to: custom.to } : null,
          );
    const kind = seriesKind(range, { from, to, today });
    const prevPeriod = previousPeriod({
      rangeId: range,
      from,
      to,
      today,
      nowMs: now(),
      oldestDay: today - (RETENTION_DAYS - 1),
      compare,
      offsets,
    });
    return { offsets, today, from, to, kind, prevPeriod };
  }

  // Sends the queries of the first `load()` while the start queries are on their way. The state has the UTC zone
  // then, and a new site is in UTC. Each call here has the arguments of its call in `load()`.
  function warmFirstView(): void {
    warm = new Map();
    try {
      const { range, filters } = state;
      const { offsets, today, from, to, kind, prevPeriod } = period();
      ask("live", site);
      if (range === "realtime") {
        ask("stats", site, from, to);
        ask("realtime", site);
        return;
      }
      ask("conversions", site, from, to, filters);
      const recut = (f: number) => wantsRecut(state.siteZone, f, today);
      if (filters.length > 0) {
        if (!recut(from)) ask("filteredStats", site, from, to, filters);
        if (kind === "day") ask("stats", site, today - (RETENTION_DAYS - 1), today);
        return;
      }
      if (!recut(from)) ask("stats", site, from, to);
      if (kind === "hour") {
        const shown = dayHours(offsets, from);
        ask("hourly", site, shown.fromHour, shown.toHour);
      }
      if (prevPeriod?.kind === "days" && !recut(prevPeriod.from)) ask("stats", site, prevPeriod.from, prevPeriod.to);
      if (prevPeriod?.kind === "hours") {
        const before = dayHours(offsets, prevPeriod.prevDay);
        ask("hourly", site, before.fromHour, before.toHour);
      }
      if (kind === "day" || kind === "month") ask("stats", site, today - (RETENTION_DAYS - 1), today);
    } catch {
      // `load()` then sends the queries itself.
    }
  }

  function warmFunnel(selected: string | null, mine: typeof warm): void {
    if (warm !== mine || !selected || state.range === "realtime") return;
    try {
      const { from, to } = period();
      ask("funnel", site, selected, from, to, state.filters);
    } catch {
      // `loadFunnel()` then sends the query itself.
    }
  }

  async function load(first = false): Promise<void> {
    if (!client) return;
    if (!first) warm = null;
    stopPoll();
    stopRealtime();
    const id = ++seq;
    const { range, compare } = state;
    try {
      const { offsets, today, from, to, kind, prevPeriod } = period();
      const goals = range === "realtime" ? IDLE_GOALS : LOADING_GOALS;
      if (state.stats !== null) {
        emit({ from, to, loading: true, failed: "", ...NO_COMPARISON, goals });
      } else {
        emit({ from, to, status: "loading", error: "", loading: false, failed: "", goals });
      }
      const filters = state.filters;
      if (range !== "realtime") loadGoals(client, id, from, to, filters);
      loadEventProps(state.eventProps.event);
      loadFunnel();
      if (filters.length > 0 && range !== "realtime") {
        await loadFiltered(client, id, filters, range, kind, from, to, prevPeriod, today);
        return;
      }
      const shownHours = kind === "hour" ? dayHours(offsets, from) : null;
      const prevDayHours = prevPeriod?.kind === "hours" ? dayHours(offsets, prevPeriod.prevDay) : null;
      const wantsMain = range !== "realtime" && wantsRecut(state.siteZone, from, today);
      const readDays = async (f: number, t: number, wants: boolean) => {
        if (wants) {
          try {
            const r = await client.filteredStats(site, f, t, [], true);
            if (r && keepsRecut(f, r.firstDay)) return { stats: asSiteStats(r, f), recut: true };
          } catch {
            // falls back to the aggregates
          }
        }
        return { stats: await client.stats(site, f, t), recut: false };
      };
      const [main, extra, previous] = await Promise.all([
        readDays(from, to, wantsMain),
        shownHours
          ? client.hourly(site, shownHours.fromHour, shownHours.toHour)
          : range === "realtime"
            ? client.realtime(site)
            : null,
        !prevPeriod
          ? null
          : prevPeriod.kind === "days"
            ? settled(
                async () =>
                  (await readDays(prevPeriod.from, prevPeriod.to, wantsRecut(state.siteZone, prevPeriod.from, today)))
                    .stats,
                null,
              )
            : settled(
                () =>
                  client.hourly(
                    site,
                    (prevDayHours as { fromHour: number; toHour: number }).fromHour,
                    (prevDayHours as { fromHour: number; toHour: number }).toHour,
                  ),
                null,
              ),
      ]);
      const { stats, recut } = main;
      if (id !== seq) return;
      if (!hasData(stats) && isOwner) {
        const wide = await retentionStats(client);
        if (id !== seq) return;
        if (!hasData(wide)) {
          emit({ ...EMPTY_DATA, status: "waiting", error: "" });
          waitingSince = now();
          schedulePoll();
          return;
        }
      }
      let change: ComparisonData = NO_COMPARISON;
      if (prevPeriod?.kind === "days" && previous) {
        change = daysChange(prevPeriod, previous as SiteStats);
      } else if (
        prevPeriod?.kind === "hours" &&
        Array.isArray(previous) &&
        (compare.mode !== "year" || previous.length)
      ) {
        change = hoursChange(prevPeriod, previous, (extra as HourRow[] | null) ?? []);
      }
      emit({
        status: "ready",
        error: "",
        loading: false,
        stats: stats as SiteStats,
        filterInfo: null,
        recut,
        ...change,
        previousUnread: !!prevPeriod && change === NO_COMPARISON,
        hours: kind === "hour" ? (extra as HourRow[]) : null,
        realtime: range === "realtime" ? (extra as Realtime) : null,
      });
      if (range === "realtime") scheduleRealtime();
      // The chart of days and of months reads the first stored day from the baseline.
      if (kind === "day" || kind === "month") loadBaseline();
    } catch (error) {
      if (id !== seq) return;
      if (isUnknownSite(error)) {
        emit({ ...EMPTY_DATA, status: "not-found", error: NO_SITE });
        return;
      }
      const text = formatError(error);
      if (signedIn && !isOwner && isNotAuthorized(error)) {
        retryLoad = false;
      } else if (state.stats !== null && text !== FILTER_RANGE_TOO_LARGE && text !== NOT_PUBLIC) {
        // The last good report stays on screen. `loading` stays true, so the page keeps it as old data.
        emit({ failed: text });
        return;
      }
      emit({ ...EMPTY_DATA, status: "error", error: text });
    }
  }

  async function start(): Promise<void> {
    if (!client) return;
    stopPoll();
    stopRefresh();
    const id = ++seq;
    const started = ++session;
    baselineSite = null;
    retryLoad = false;
    isOwner = false;

    let owner: boolean | undefined;
    emit(makeInitialState(readSearch()));
    warmFirstView();
    const warmed = warm;

    try {
      const zonePromise = settled(() => client.siteTimeZone(site), UTC_SITE_ZONE);
      const sitesPromise = (async () => ({
        listed: signedIn ? await client.listSites() : null,
        open: signedIn ? [] : await client.listPublicSites(),
      }))().catch((error) => {
        // Only this answer says "not an owner". After another error, the page does not know it.
        if (signedIn && isNotOwner(error)) owner = false;
        return null;
      });
      const funnelsPromise = (async () => client.listFunnels(site))().then(
        (list) => ({ ...NO_FUNNELS, list }),
        (error) => ({ ...NO_FUNNELS, listError: formatError(error) }),
      );
      const libPromise = import("../lib/funnels.ts");
      const selectedPromise = Promise.all([funnelsPromise, libPromise]).then(([listed, lib]) => {
        const wanted = lib.readFunnelParam(readSearch());
        const list = listed.list ?? [];
        const selected = (list.find((f) => f.name === wanted) ?? list[0])?.name ?? null;
        if (started === session) warmFunnel(selected, warmed);
        return selected;
      });
      // A start that ends early reads none of these.
      selectedPromise.catch(() => {});
      const notesPromise = settled(() => noteStore.list(site), [] as Note[]);
      let ids: string[] = [];
      let isPublic: boolean | null = null;
      const sites = await sitesPromise;
      if (started !== session) return;
      if (sites?.listed) {
        ids = sites.listed.map((s) => s.id);
        isPublic = sites.listed.find((s) => s.id === site)?.isPublic ?? null;
        isOwner = owner = true;
      } else if (sites) {
        ids = sites.open;
        if (ids.includes(site)) isPublic = true;
      }

      if (signedIn && isOwner && !ids.includes(site)) {
        retryLoad = false;
        warm = null;
        emit({ sites: ids, owner: true, status: "not-found", error: NO_SITE, loading: false });
        return;
      }

      const [resolvedZone, listedNotes, listedFunnels, lib, selected] = await Promise.all([
        zonePromise,
        notesPromise,
        funnelsPromise,
        libPromise,
        selectedPromise,
      ]);
      if (started !== session) return;
      funnelLib = lib;
      wantedFunnel = lib.readFunnelParam(readSearch());

      const siteZone = resolvedZone ?? UTC_SITE_ZONE;
      // The warm queries have the days of UTC. Another zone has other days: `load()` asks again.
      if (siteZone.offsets.some((o) => o.minutes !== 0) || warm !== warmed) warm = null;
      emit({
        sites: sitesWith(ids, site),
        notes: Array.isArray(listedNotes) ? listedNotes : [],
        owner,
        isPublic,
        siteZone,
        funnels: { ...listedFunnels, selected },
      });
      retryLoad = true;
      startLive(true);
      if (id === seq) await load(true);
    } catch (error) {
      if (id !== seq) return;
      emit({ status: "error", error: errorMessage(error), loading: false });
    } finally {
      if (warm === warmed) warm = null;
      if (started === session && state.owner !== owner) emit({ owner });
    }
  }

  const actions: SiteActions = {
    selectSite(id: string) {
      if (!client || !id || id === state.site) return;
      stopPoll();
      stopRefresh();
      seq++;
      navigate(pathForSite(id));
    },
    selectRange(id: string) {
      // After a failed load the bar marks the old range, so the same choice again is a new try.
      if (!client || (id === state.range && !state.failed) || !RANGES.some((preset) => preset.id === id)) return;
      stopRefresh();
      state = { ...state, range: id, day: null };
      writeUrl();
      startLive(false);
      void load();
    },
    selectCustomRange(fromDay: number, toDay: number) {
      if (!client || !Number.isInteger(fromDay) || !Number.isInteger(toDay)) return;
      const today = currentToday();
      if (fromDay > toDay || toDay > today || fromDay < today - (MAX_CUSTOM_DAYS - 1)) return;
      if (state.range === CUSTOM_RANGE.id && fromDay === custom.from && toDay === custom.to) return;
      stopRealtime();
      custom = { from: fromDay, to: toDay };
      state = { ...state, range: CUSTOM_RANGE.id, day: null };
      writeUrl();
      void load();
    },
    selectCompare(compare: Compare) {
      if (compareParam(compare) === compareParam(state.compare)) return;
      state = { ...state, compare };
      writeUrl();
      if (client) void load();
      else notify();
    },
    selectMetric(id: string) {
      if (!METRICS.some((m) => m.id === id) || id === state.metric) return;
      state = { ...state, metric: id };
      writeUrl();
      notify();
    },
    selectZone(zone: "local" | "utc") {
      if (!ZONES.includes(zone) || zone === state.zone) return;
      state = { ...state, zone };
      writeUrl();
      notify();
    },
    selectView(view: ChartView) {
      if ((view !== "time" && view !== "hours") || view === state.view) return;
      state = { ...state, view };
      writeUrl();
      notify();
    },
    async hourly(fromHour: number, toHour: number) {
      if (!client) return null;
      try {
        return await client.hourly(site, fromHour, toHour);
      } catch {
        return null;
      }
    },
    setFilter(filter: Filter) {
      changeFilters(setFilter(state.filters, filter));
    },
    removeFilter(dimension: FilterDimension) {
      changeFilters(removeFilter(state.filters, dimension));
    },
    clearFilters() {
      changeFilters([]);
    },
    selectEvent(key: string | null) {
      loadEventProps(key);
    },
    selectFunnel(name: string) {
      const { list, selected } = state.funnels;
      if (name === selected || !list?.some((f) => f.name === name)) return;
      wantedFunnel = name;
      loadFunnel(name);
      writeUrl();
    },
    retry() {
      // Only a new start asks for the list of the funnels again.
      void (retryLoad && !state.funnels.listError ? load() : start());
    },
    async dayTop(day: number) {
      if (!client) return null;
      const key = `${site}|${day}`;
      const cacheable = day < currentToday();
      if (cacheable && topCache.has(key)) return topCache.get(key) ?? null;
      try {
        const top = topOfDay(await client.stats(site, day, day));
        if (cacheable) topCache.set(key, top);
        return top;
      } catch {
        return null;
      }
    },
    async saveNote(day: number, text: string) {
      if (!state.owner) return { error: "Only owners can change notes." };
      const mine = session;
      try {
        const saved = await noteStore.save(site, day, text);
        if (mine !== session) return {};
        emit({ notes: saved, noteError: "" });
        return {};
      } catch (error) {
        if (mine !== session) return {};
        const message = error instanceof Error ? error.message : String(error);
        emit({ noteError: message });
        return { error: message };
      }
    },
  };

  return {
    ...actions,
    actions,
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start,
    dispose() {
      stopPoll();
      stopRefresh();
      seq++;
      session++;
      warm = null;
      listeners.clear();
    },
    refreshLive() {
      if (!client || !isVisible()) return Promise.resolve();
      return fetchLive();
    },
  };
}
