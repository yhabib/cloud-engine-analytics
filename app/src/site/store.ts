import { type ChangeStats, hourTotals, previousPeriod } from "../lib/changes.ts";
import { errorMessage, isNotAuthorized, isUnknownSite, NO_SITE } from "../lib/errors.ts";
import { FILTER_RANGE_TOO_LARGE, readFilters, removeFilter, setFilter, withFilters } from "../lib/filters.ts";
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
  type SiteTimeZone,
  seriesKind,
  sitePath,
} from "../lib/shared.ts";
import { dayHours, filteredHoursToUtc, siteToday, UTC_SITE_ZONE } from "../lib/site-zone.ts";
import { keepsRecut, wantsRecut } from "../lib/recut.ts";
import { topOfDay } from "../lib/spikes.ts";
import { ZONES } from "../lib/zone.ts";
import { readZone, sameZone, writeZone, zoneCacheKey } from "../lib/zone-cache.ts";
import type { EventPropsState, FunnelsState, GoalsState, Note, SiteActions, SiteState, SiteStats } from "./types.ts";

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

const hoursChange = (
  p: Extract<NonNullable<ReturnType<typeof previousPeriod>>, { kind: "hours" }>,
  prevHours: HourRow[],
  curHours: readonly HourRow[],
) => ({
  previous: hourTotals(prevHours, p.prevFromHour, p.prevToHour),
  previousRows: { kind: "hours" as const, day: p.prevDay, fromHour: p.prevFromHour, hours: prevHours },
  current: hourTotals(curHours, p.fromHour, p.toHour),
});

const settled = <T>(fn: () => Promise<T> | T, fallback: T) =>
  Promise.resolve()
    .then(fn)
    .catch(() => fallback);

// Starts a request now for a reader that awaits it later, or never: the empty catch only stops
// an unhandled rejection, and the reader still gets the error.
const early = <T>(fn: () => Promise<T> | T): Promise<T> => {
  let request: Promise<T>;
  try {
    request = Promise.resolve(fn());
  } catch (error) {
    request = Promise.reject(error);
  }
  request.catch(() => {});
  return request;
};

const IDLE_GOALS = { status: "idle", error: "", data: null, from: null } as const satisfies GoalsState;
const IDLE_EVENT_PROPS: EventPropsState = { ...IDLE_GOALS, event: null };
const LOADING_GOALS: GoalsState = { ...IDLE_GOALS, status: "loading" };
const NO_FUNNELS: FunnelsState = { ...IDLE_GOALS, list: null, listError: "", selected: null };
const EMPTY_DATA = {
  loading: false,
  stats: null,
  filterInfo: null,
  previous: null,
  previousRows: null,
  current: null,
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

export function createSiteStore({
  client,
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
      day: p.range === NOTE_RANGE ? parseDay(rawSearch) : null,
      from: null,
      to: null,
      zone: p.tz === "utc" ? "utc" : "local",
      siteZone: UTC_SITE_ZONE,
      metric: p.metric,
      filters: readFilters(rawSearch),
      status: "loading",
      error: "",
      baseline: null,
      live: null,
      sites: [],
      owner: false,
      notes: [],
      noteError: "",
      goals: IDLE_GOALS,
      eventProps: IDLE_EVENT_PROPS,
      funnels: NO_FUNNELS,
    };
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
  // Requests that start before their reader: the baseline with the first stats, the live count
  // with the start queries.
  let warmRetention: { today: number; stats: ReturnType<FullClient["stats"]> } | null = null;
  let warmLive: ReturnType<FullClient["live"]> | null = null;
  const zoneKey = zoneCacheKey(canister, site);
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
    const warm = warmRetention;
    warmRetention = null;
    if (warm && warm.today === today) return warm.stats;
    return activeClient.stats(site, today - (RETENTION_DAYS - 1), today);
  };

  function warmBaseline(activeClient: FullClient): void {
    if (baselineSite === site || warmRetention) return;
    const today = currentToday();
    warmRetention = { today, stats: early(() => activeClient.stats(site, today - (RETENTION_DAYS - 1), today)) };
  }

  async function fetchLive(): Promise<void> {
    if (!client) return;
    const token = liveToken;
    let live: number | null = null;
    const warm = warmLive;
    warmLive = null;
    try {
      const n = Number(await (warm ?? client.live(site)));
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
    return (targetSite === state.site && wantedFunnel && funnelLib?.withFunnel(path, state.funnels.selected)) || path;
  }

  function writeUrl(): void {
    setUrl(pathForSite(state.site, state.filters));
  }

  // Returns the state patch of a filtered load, or null when a newer load started.
  async function readFiltered(
    activeClient: FullClient,
    id: number,
    filters: Filter[],
    range: string,
    kind: string,
    from: number,
    to: number,
    prevPeriod: ReturnType<typeof previousPeriod>,
    today: number,
    siteZone: SiteTimeZone,
  ): Promise<Partial<SiteState> | null> {
    const offsets = siteZone.offsets;
    const read = async (f: number, t: number) => {
      if (wantsRecut(siteZone, f, today)) {
        const r = await activeClient.filteredStats(site, f, t, filters, true);
        if (keepsRecut(f, r.firstDay)) return { result: r, recut: true };
      }
      return { result: await activeClient.filteredStats(site, f, t, filters), recut: false };
    };
    const { result, recut } = await read(from, to);
    if (id !== seq) return null;
    const firstDay = result.firstDay;
    const shownFrom = firstDay === null ? from : Math.min(Math.max(from, firstDay), to);
    const hours = kind === "hour" ? filteredHoursToUtc(result.hours, from, offsets) : null;
    const stats = asSiteStats(result, shownFrom);
    const filterInfo = {
      firstDay,
      partial: result.partial,
      clipped: firstDay === null || firstDay > from || range === "12m",
    };
    let change: { previous: ChangeStats | null; previousRows: SiteState["previousRows"]; current: ChangeStats | null } =
      { previous: null, previousRows: null, current: null };
    if (prevPeriod && firstDay !== null) {
      const prevStart = prevPeriod.kind === "days" ? prevPeriod.from : prevPeriod.prevDay;
      if (prevStart >= firstDay) {
        try {
          if (prevPeriod.kind === "days") {
            const p = (await read(prevPeriod.from, prevPeriod.to)).result;
            if (p) {
              change = {
                previous: asSiteStats(p, prevPeriod.from),
                previousRows: { ...prevPeriod, days: p.days, durations: p.durations },
                current: null,
              };
            }
          } else {
            const p = (await read(prevPeriod.prevDay, prevPeriod.prevDay)).result;
            if (p)
              change = hoursChange(prevPeriod, filteredHoursToUtc(p.hours, prevPeriod.prevDay, offsets), hours ?? []);
          }
        } catch {
          change = { previous: null, previousRows: null, current: null };
        }
        if (id !== seq) return null;
      }
    }
    return {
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
    };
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

  function showGoals(id: number, from: number, request: ReturnType<FullClient["conversions"]>): void {
    request.then(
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

  function readMain(
    activeClient: FullClient,
    range: string,
    kind: string,
    from: number,
    to: number,
    prevPeriod: ReturnType<typeof previousPeriod>,
    today: number,
    siteZone: SiteTimeZone,
  ) {
    const offsets = siteZone.offsets;
    const shownHours = kind === "hour" ? dayHours(offsets, from) : null;
    const prevDayHours = prevPeriod?.kind === "hours" ? dayHours(offsets, prevPeriod.prevDay) : null;
    const wantsMain = range !== "realtime" && wantsRecut(siteZone, from, today);
    const readDays = async (f: number, t: number, wants: boolean) => {
      if (wants) {
        try {
          const r = await activeClient.filteredStats(site, f, t, [], true);
          if (r && keepsRecut(f, r.firstDay)) return { stats: asSiteStats(r, f), recut: true };
        } catch {
          // falls back to the aggregates
        }
      }
      return { stats: await activeClient.stats(site, f, t), recut: false };
    };
    return Promise.all([
      readDays(from, to, wantsMain),
      shownHours
        ? activeClient.hourly(site, shownHours.fromHour, shownHours.toHour)
        : range === "realtime"
          ? activeClient.realtime(site)
          : null,
      !prevPeriod
        ? null
        : prevPeriod.kind === "days"
          ? settled(
              async () =>
                (await readDays(prevPeriod.from, prevPeriod.to, wantsRecut(siteZone, prevPeriod.from, today))).stats,
              null,
            )
          : settled(
              () =>
                activeClient.hourly(
                  site,
                  (prevDayHours as { fromHour: number; toHour: number }).fromHour,
                  (prevDayHours as { fromHour: number; toHour: number }).toHour,
                ),
              null,
            ),
    ]).then(([main, extra, previous]) => ({ ...main, extra, previous }));
  }

  // With `ready`, the requests start at once and the state changes wait until `ready` gives true.
  async function load(ready?: Promise<boolean>): Promise<void> {
    if (!client) return;
    const activeClient = client;
    stopPoll();
    stopRealtime();
    const id = ++seq;
    const { range } = state;
    try {
      const siteZone = state.siteZone;
      const offsets = siteZone.offsets;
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
      const goals = range === "realtime" ? IDLE_GOALS : LOADING_GOALS;
      const prevPeriod = previousPeriod({
        rangeId: range,
        from,
        to,
        today,
        nowMs: now(),
        oldestDay: today - (RETENTION_DAYS - 1),
        offsets,
      });
      const filters = state.filters;
      const filtered = filters.length > 0 && range !== "realtime";
      const goalsRequest = range === "realtime" ? null : early(() => activeClient.conversions(site, from, to, filters));
      const filteredRequest = filtered
        ? early(() => readFiltered(activeClient, id, filters, range, kind, from, to, prevPeriod, today, siteZone))
        : null;
      const mainRequest = filtered
        ? null
        : early(() => readMain(activeClient, range, kind, from, to, prevPeriod, today, siteZone));
      if (kind === "day") warmBaseline(activeClient);
      if (ready && !(await ready)) return;
      if (id !== seq) return;

      if (state.stats !== null) {
        emit({ from, to, loading: true, previous: null, previousRows: null, current: null, goals });
      } else {
        emit({ from, to, status: "loading", error: "", loading: false, goals });
      }
      if (goalsRequest) showGoals(id, from, goalsRequest);
      loadEventProps(state.eventProps.event);
      loadFunnel();
      if (filteredRequest) {
        const patch = await filteredRequest;
        if (patch === null || id !== seq) return;
        emit(patch);
        if (kind === "day") loadBaseline();
        return;
      }
      const { stats, recut, extra, previous } = await (mainRequest as NonNullable<typeof mainRequest>);
      if (id !== seq) return;
      if (!hasData(stats) && isOwner) {
        const wide = await retentionStats(activeClient);
        if (id !== seq) return;
        if (!hasData(wide)) {
          emit({ ...EMPTY_DATA, status: "waiting", error: "" });
          waitingSince = now();
          schedulePoll();
          return;
        }
      }
      let change: {
        previous: ChangeStats | null;
        previousRows: SiteState["previousRows"];
        current: ChangeStats | null;
      } = { previous: null, previousRows: null, current: null };
      if (prevPeriod?.kind === "days" && previous) {
        const previousStats = previous as SiteStats;
        change = {
          previous: previousStats,
          previousRows: { ...prevPeriod, days: previousStats.days, durations: previousStats.durations },
          current: null,
        };
      } else if (prevPeriod?.kind === "hours" && previous) {
        change = hoursChange(prevPeriod, previous as HourRow[], (extra as HourRow[] | null) ?? []);
      }
      emit({
        status: "ready",
        error: "",
        loading: false,
        stats: stats as SiteStats,
        filterInfo: null,
        recut,
        ...change,
        hours: kind === "hour" ? (extra as HourRow[]) : null,
        realtime: range === "realtime" ? (extra as Realtime) : null,
      });
      if (range === "realtime") scheduleRealtime();
      if (kind === "day") loadBaseline();
    } catch (error) {
      if (id !== seq) return;
      warmRetention = null;
      if (isUnknownSite(error)) {
        emit({ ...EMPTY_DATA, status: "not-found", error: NO_SITE });
        return;
      }
      if (signedIn && !isOwner && isNotAuthorized(error)) {
        retryLoad = false;
      }
      emit({ ...EMPTY_DATA, status: "error", error: formatError(error) });
    }
  }

  async function start(): Promise<void> {
    if (!client) return;
    const activeClient = client;
    stopPoll();
    stopRefresh();
    let id = ++seq;
    const started = ++session;
    baselineSite = null;
    retryLoad = false;
    isOwner = false;
    warmRetention = null;

    emit(makeInitialState(readSearch()));

    let open: (go: boolean) => void = () => {};
    const ready = new Promise<boolean>((resolve) => {
      open = resolve;
    });
    try {
      // All the start queries run at once. With a known zone, the stats queries run with them.
      const zonePromise = settled(() => activeClient.siteTimeZone(site), null as SiteTimeZone | null);
      const sitesPromise = settled(
        async () =>
          signedIn
            ? { ids: (await activeClient.listSites()).map((s) => s.id), owner: true }
            : { ids: await activeClient.listPublicSites(), owner: false },
        { ids: [] as string[], owner: false },
      );
      const funnelsPromise = early(() => activeClient.listFunnels(site)).then(
        (list) => ({ ...NO_FUNNELS, list }),
        (error) => ({ ...NO_FUNNELS, listError: formatError(error) }),
      );
      const notesPromise = settled(() => noteStore.list(site), [] as Note[]);
      const libPromise = early(() => import("../lib/funnels.ts"));
      warmLive = early(() => activeClient.live(site));
      const cachedZone = readZone(storage, zoneKey);
      let first: Promise<void> | null = null;
      if (cachedZone) {
        state = { ...state, siteZone: cachedZone };
        first = load(ready);
        id = seq;
      }

      const listed = await sitesPromise;
      if (started !== session) return;
      const ids = listed.ids;
      isOwner = listed.owner;
      if (signedIn && isOwner && !ids.includes(site)) {
        retryLoad = false;
        warmLive = null;
        emit({ sites: ids, owner: true, status: "not-found", error: NO_SITE, loading: false });
        return;
      }

      const [resolvedZone, listedNotes, listedFunnels, lib] = await Promise.all([
        zonePromise,
        notesPromise,
        funnelsPromise,
        libPromise,
      ]);
      funnelLib = lib;
      wantedFunnel = lib.readFunnelParam(readSearch());
      if (started !== session) return;

      const siteZone = resolvedZone ?? UTC_SITE_ZONE;
      if (resolvedZone) writeZone(storage, zoneKey, resolvedZone);
      const list = listedFunnels.list ?? [];
      const selected = (list.find((f) => f.name === wantedFunnel) ?? list[0])?.name ?? null;
      emit({
        sites: sitesWith(ids, site),
        notes: Array.isArray(listedNotes) ? listedNotes : [],
        owner: isOwner,
        siteZone,
        funnels: { ...listedFunnels, selected },
      });
      retryLoad = true;
      startLive(true);
      if (id !== seq) return;
      if (first && cachedZone && sameZone(cachedZone, siteZone)) {
        open(true);
        await first;
      } else {
        open(false);
        await load();
      }
    } catch (error) {
      if (id !== seq) return;
      emit({ status: "error", error: errorMessage(error), loading: false });
    } finally {
      open(false);
      if (started === session && isOwner && !state.owner) emit({ owner: true });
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
      if (!client || id === state.range || !RANGES.some((preset) => preset.id === id)) return;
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
      void (retryLoad ? load() : start());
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
      warmRetention = null;
      warmLive = null;
      listeners.clear();
    },
    refreshLive() {
      if (!client || !isVisible()) return Promise.resolve();
      return fetchLive();
    },
  };
}
