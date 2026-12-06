import { type ChangeStats, hourTotals, previousPeriod } from "../lib/changes.ts";
import { errorMessage, isNotAuthorized, isUnknownSite, NO_SITE } from "../lib/errors.ts";
import { createNoteStore, type NoteStorage } from "../lib/notes.ts";
import {
  CUSTOM_RANGE,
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
  todayDay,
} from "../lib/shared.ts";
import { topOfDay } from "../lib/spikes.ts";
import { ZONES } from "../lib/zone.ts";
import type { Note, SiteActions, SiteState, SiteStats } from "./types.ts";

export const LIVE_MS = 30000;
export const REALTIME_MS = 30000;
export const TODAY_MS = 120000;
export const POLL_MS = 5000;
export const POLL_FAST_MS = 300000;
export const POLL_MAX_MS = 60000;
export const RETENTION_DAYS = 396;

const NOT_OWNER_NOTES = "Only owners can change notes.";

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

  const initialSearch = readSearch();
  const initialParams = parseParams(initialSearch);
  let custom: { from: number | null; to: number | null } = {
    from: initialParams.from,
    to: initialParams.to,
  };

  let state: SiteState = {
    site,
    canister,
    range: initialParams.range,
    day: initialParams.range === NOTE_RANGE ? parseDay(initialSearch) : null,
    from: null,
    to: null,
    zone: initialParams.tz === "utc" ? "utc" : "local",
    metric: initialParams.metric,
    status: "loading",
    error: "",
    loading: false,
    stats: null,
    previous: null,
    current: null,
    hours: null,
    realtime: null,
    baseline: null,
    live: null,
    sites: [],
    owner: false,
    notes: [],
    noteError: "",
  };

  const listeners = new Set<() => void>();
  let seq = 0;
  let session = 0;
  let retryLoad = false;
  let isOwner = false;
  let ownerListing: ReturnType<FullClient["listSites"]> | null = null;
  let baselineSite: string | null = null;
  const topCache = new Map<string, { source: string | null; page: string | null }>();

  let pollTimer: unknown = null;
  let waitingSince = 0;
  let pollDelay = POLL_MS;
  let liveTimer: unknown = null;
  let liveToken = 0;
  let realtimeTimer: unknown = null;
  let todayTimer: unknown = null;
  let realtimeToken = 0;

  const notify = () => {
    for (const listener of [...listeners]) listener();
  };

  const emit = (patch: Partial<SiteState> = {}) => {
    state = { ...state, ...patch };
    notify();
  };

  const stopPoll = () => {
    pollDelay = POLL_MS;
    if (pollTimer !== null) {
      clearTimer(pollTimer);
      pollTimer = null;
    }
  };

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
    if (todayTimer !== null) {
      clearTimer(todayTimer);
      todayTimer = null;
    }
  };

  const stopRefresh = () => {
    stopLive();
    stopRealtime();
  };

  const retentionStats = (activeClient: FullClient) => {
    const today = todayDay(now());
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
    realtimeTimer = setTimer(async () => {
      realtimeTimer = null;
      const token = realtimeToken;
      if (isVisible()) {
        try {
          const realtime = await client.realtime(site);
          if (token === realtimeToken && state.status === "ready" && state.range === "realtime") {
            emit({ realtime });
          }
        } catch {
          // keep the last data
        }
      }
      if (token === realtimeToken && realtimeTimer === null) scheduleRealtime();
    }, REALTIME_MS);
  }

  function scheduleToday(): void {
    if (!client) return;
    todayTimer = setTimer(async () => {
      todayTimer = null;
      const token = realtimeToken;
      if (state.status === "ready" && state.range === "realtime" && isVisible()) {
        try {
          const today = todayDay(now());
          const stats = await client.stats(site, today, today);
          if (token === realtimeToken) emit({ stats, from: today, to: today });
        } catch {
          // keep the last data
        }
      }
      if (token === realtimeToken && todayTimer === null) scheduleToday();
    }, TODAY_MS);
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
    pollTimer = setTimer(() => {
      pollTimer = null;
      if (now() - waitingSince >= POLL_FAST_MS) pollDelay = Math.min(pollDelay * 2, POLL_MAX_MS);
      if (isVisible()) void check();
      else schedulePoll();
    }, pollDelay);
  }

  async function check(): Promise<void> {
    if (!client) return;
    const id = seq;
    let found = false;
    try {
      const today = todayDay(now());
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

  function pathForSite(targetSite: string): string {
    return sitePath(targetSite, {
      canister: canister ?? undefined,
      range: state.range,
      ...customDates(state.range, custom),
      metric: state.metric,
      tz: state.zone,
      ...(state.range === NOTE_RANGE ? { day: state.day } : {}),
    });
  }

  function writeUrl(): void {
    setUrl(pathForSite(state.site));
  }

  async function load(): Promise<void> {
    if (!client) return;
    stopPoll();
    stopRealtime();
    const id = ++seq;
    const { range } = state;
    try {
      const today = todayDay(now());
      const { from, to } =
        range === NOTE_RANGE
          ? noteDays(state.day as number)
          : rangeDays(
              range,
              today,
              custom.from !== null && custom.to !== null ? { from: custom.from, to: custom.to } : null,
            );
      const kind = seriesKind(range, { from, to, today });
      if (state.stats !== null) {
        emit({ from, to, loading: true, previous: null, current: null });
      } else {
        emit({ from, to, status: "loading", error: "", loading: false });
      }
      const prevPeriod = previousPeriod({
        rangeId: range,
        from,
        to,
        today,
        nowMs: now(),
        oldestDay: today - (RETENTION_DAYS - 1),
      });
      const [stats, extra, previous] = await Promise.all([
        client.stats(site, from, to),
        kind === "hour"
          ? client.hourly(site, from * 24, from * 24 + 23)
          : range === "realtime"
            ? client.realtime(site)
            : null,
        !prevPeriod
          ? null
          : prevPeriod.kind === "days"
            ? Promise.resolve()
                .then(() => client.stats(site, prevPeriod.from, prevPeriod.to))
                .then(
                  (p) => p ?? null,
                  () => null,
                )
            : Promise.resolve()
                .then(() => client.hourly(site, prevPeriod.prevFromHour, prevPeriod.prevFromHour + 23))
                .then(
                  (p) => p ?? null,
                  () => null,
                ),
      ]);
      if (id !== seq) return;
      const empty = !hasData(stats);
      if (empty && ownerListing) {
        // A range shortcut can return empty stats before start knows whether the site is owned.
        await ownerListing.catch(() => {});
        if (id !== seq) return;
      }
      if (empty && isOwner) {
        const wide = await retentionStats(client);
        if (id !== seq) return;
        if (!hasData(wide)) {
          waitingSince = now();
          emit({
            status: "waiting",
            error: "",
            loading: false,
            stats: null,
            previous: null,
            current: null,
            hours: null,
            realtime: null,
          });
          if (id === seq) schedulePoll();
          return;
        }
      }
      let prev: ChangeStats | null = null;
      let cur: ChangeStats | null = null;
      if (prevPeriod?.kind === "days") {
        prev = (previous as SiteStats | null) ?? null;
      } else if (prevPeriod?.kind === "hours" && previous) {
        prev = hourTotals(previous as HourRow[], prevPeriod.prevFromHour, prevPeriod.prevToHour);
        cur = hourTotals((extra as HourRow[] | null) ?? [], prevPeriod.fromHour, prevPeriod.toHour);
      }
      emit({
        status: "ready",
        error: "",
        loading: false,
        stats: stats as SiteStats,
        previous: prev,
        current: cur,
        hours: kind === "hour" ? (extra as HourRow[]) : null,
        realtime: range === "realtime" ? (extra as Realtime) : null,
      });
      if (id !== seq) return;
      if (range === "realtime") {
        scheduleRealtime();
        scheduleToday();
      }
      if (kind === "day") loadBaseline();
    } catch (error) {
      if (id !== seq) return;
      if (isUnknownSite(error)) {
        emit({
          status: "not-found",
          error: NO_SITE,
          loading: false,
          stats: null,
          previous: null,
          current: null,
          hours: null,
          realtime: null,
        });
        return;
      }
      if (signedIn && !isOwner && isNotAuthorized(error)) {
        retryLoad = false;
      }
      emit({
        status: "error",
        error: errorMessage(error),
        loading: false,
        stats: null,
        previous: null,
        current: null,
        hours: null,
        realtime: null,
      });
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
    ownerListing = null;

    const currentSearch = readSearch();
    const params = parseParams(currentSearch);
    custom = { from: params.from, to: params.to };

    emit({
      range: params.range,
      day: params.range === NOTE_RANGE ? parseDay(currentSearch) : null,
      from: null,
      to: null,
      zone: params.tz === "utc" ? "utc" : "local",
      metric: params.metric,
      status: "loading",
      error: "",
      loading: false,
      stats: null,
      previous: null,
      current: null,
      hours: null,
      realtime: null,
      baseline: null,
      live: null,
      sites: [],
      owner: false,
      notes: [],
      noteError: "",
    });

    try {
      let ids: string[] = [];
      try {
        if (signedIn) {
          ownerListing = client.listSites();
          const listed = await ownerListing;
          if (started !== session) return;
          ids = listed.map((s) => s.id);
          isOwner = true;
        } else {
          ids = await client.listPublicSites();
          if (started !== session) return;
        }
      } catch {
        if (started !== session) return;
      }
      ownerListing = null;

      if (signedIn && isOwner && !ids.includes(site)) {
        seq++;
        stopPoll();
        stopRefresh();
        retryLoad = false;
        emit({
          sites: ids,
          owner: true,
          status: "not-found",
          error: NO_SITE,
          loading: false,
          stats: null,
          previous: null,
          current: null,
          hours: null,
          realtime: null,
        });
        return;
      }

      let siteNotes: Note[] = [];
      try {
        const listed = await noteStore.list(site);
        if (Array.isArray(listed)) siteNotes = listed;
      } catch {
        siteNotes = [];
      }
      if (started !== session) return;

      retryLoad = true;
      emit({ sites: sitesWith(ids, site), notes: siteNotes, owner: isOwner });
      if (started !== session) return;
      startLive(true);
      if (id === seq) await load();
    } catch (error) {
      if (started !== session) return;
      emit({ status: "error", error: errorMessage(error), loading: false });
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
      const today = todayDay(now());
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
    retry() {
      void (retryLoad ? load() : start());
    },
    async dayTop(day: number) {
      if (!client) return null;
      const key = `${site}|${day}`;
      const cacheable = day < todayDay(now());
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
      if (!state.owner) return { error: NOT_OWNER_NOTES };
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
      ownerListing = null;
      listeners.clear();
    },
    async refreshLive() {
      if (!client || !isVisible()) return;
      if (state.status === "waiting" && pollTimer !== null) {
        clearTimer(pollTimer);
        pollTimer = null;
        await Promise.all([fetchLive(), check()]);
      } else {
        await fetchLive();
      }
    },
  };
}
