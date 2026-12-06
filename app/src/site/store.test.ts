import { describe, expect, it, vi } from "vitest";
import { type NoteStorage, storageKey } from "../lib/notes.ts";
import { type DayRow, type FullClient, type HourRow, isoOfDay, type Realtime } from "../lib/shared.ts";
import {
  createSiteStore,
  LIVE_MS,
  POLL_FAST_MS,
  POLL_MAX_MS,
  POLL_MS,
  REALTIME_MS,
  RETENTION_DAYS,
  TODAY_MS,
} from "./store.ts";
import type { SiteStats } from "./types.ts";

const DAY_MS = 86400000;
const TODAY = 20500;
const NOW_MS = TODAY * DAY_MS + 12 * 3600000;

function makeStats(site: string, from: number, to: number, views = 10, overrides: Partial<SiteStats> = {}): SiteStats {
  const days: DayRow[] = views > 0 ? [{ day: to, views, sessions: views, visitors: views, bounces: 0 }] : [];
  return {
    site,
    from,
    to,
    total: { views, sessions: views, visitors: views, bounces: 0 },
    days,
    paths: views > 0 ? [{ key: "/", views, sessions: views, visitors: views }] : [],
    referrers: views > 0 ? [{ key: "x.com", views, sessions: views, visitors: views }] : [],
    utmSources: [],
    utmMediums: [],
    utmCampaigns: [],
    refs: [],
    devices: [],
    browsers: [],
    oses: [],
    languages: [],
    timeZones: [],
    events: [],
    eventDays: [],
    rejected: 0,
    pages: [],
    exitPages: [],
    ...overrides,
  };
}

function makeFakeTimers() {
  let nextId = 1;
  const scheduled = new Map<number, { fn: () => void; ms: number }>();
  const setTimer = (fn: () => void, ms: number) => {
    const id = nextId++;
    scheduled.set(id, { fn, ms });
    return id;
  };
  const clearTimer = (id: unknown) => {
    scheduled.delete(id as number);
  };
  const fireAll = async (ms?: number) => {
    const entries = [...scheduled.entries()].filter(([, t]) => ms === undefined || t.ms === ms);
    for (const [id, t] of entries) {
      scheduled.delete(id);
      t.fn();
    }
    await flush();
  };
  return { setTimer, clearTimer, scheduled, fireAll };
}

function makeFakeStorage(initial: Record<string, string> = {}): NoteStorage & { data: Map<string, string> } {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

async function flush() {
  for (let i = 0; i < 6; i++) {
    await Promise.resolve();
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function makeClient(overrides: Partial<FullClient> = {}): FullClient {
  return {
    stats: vi.fn(async (site: string, from: number, to: number) => makeStats(site, from, to, 10)),
    hourly: vi.fn(
      async (_site: string, fromHour: number): Promise<HourRow[]> => [
        { hour: fromHour, views: 4, sessions: 3, visitors: 2, bounces: 0 },
      ],
    ),
    overview: vi.fn(async () => []),
    realtime: vi.fn(async (): Promise<Realtime> => ({ live: 3, minutes: [{ minute: 100, views: 2, visitors: 1 }] })),
    live: vi.fn(async () => 7),
    listSites: vi.fn(async () => [
      { id: "landing", origins: ["https://example.com"], isPublic: true },
      { id: "blog", origins: ["https://blog.example.com"], isPublic: false },
    ]),
    listPublicSites: vi.fn(async () => ["landing"]),
    addSite: vi.fn(async () => {}),
    removeSite: vi.fn(async () => {}),
    setSitePublic: vi.fn(async () => {}),
    deleteSiteData: vi.fn(async () => {}),
    getOwners: vi.fn(async () => []),
    addOwner: vi.fn(async () => {}),
    removeOwner: vi.fn(async () => {}),
    resources: vi.fn(async () => ({ cycles: 0, stableMemoryBytes: 0, memoryBytes: 0 })),
    setPathPatterns: vi.fn(async () => {}),
    listViewers: vi.fn(async () => []),
    addViewer: vi.fn(async () => {}),
    removeViewer: vi.fn(async () => {}),
    ...overrides,
  };
}

describe("createSiteStore", () => {
  it("loads stats, previous period, baseline, sites, live count, and notes on start", async () => {
    const client = makeClient();
    const timers = makeFakeTimers();
    const storage = makeFakeStorage({
      "analytics.notes.landing": JSON.stringify([{ day: 20495, text: "launch" }]),
    });
    const store = createSiteStore({
      client,
      site: "landing",
      canister: "rrkah-fqaaa-aaaaa-aaaaq-cai",
      signedIn: true,
      search: "?id=landing&range=7d&metric=views&tz=utc",
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
      storage,
    });

    const listener = vi.fn();
    store.subscribe(listener);
    await store.start();
    await flush();

    const s = store.getState();
    expect(s.status).toBe("ready");
    expect(s.range).toBe("7d");
    expect(s.metric).toBe("views");
    expect(s.zone).toBe("utc");
    expect(s.from).toBe(TODAY - 6);
    expect(s.to).toBe(TODAY);
    expect(s.owner).toBe(true);
    expect(s.sites).toEqual(["landing", "blog"]);
    expect(s.live).toBe(7);
    expect(s.stats?.total.views).toBe(10);
    expect(client.stats).toHaveBeenCalledWith("landing", TODAY - 13, TODAY - 7);
    expect(s.previous?.total?.views).toBe(10);
    expect(s.current).toBeNull();
    expect(s.baseline).toEqual([{ day: TODAY, views: 10, sessions: 10, visitors: 10, bounces: 0 }]);
    expect(s.notes).toEqual([{ day: 20495, text: "launch" }]);
    expect(listener).toHaveBeenCalled();

    // Baseline called with retention range
    expect(client.stats).toHaveBeenCalledWith("landing", TODAY - (RETENTION_DAYS - 1), TODAY);
    store.dispose();
  });

  it("changes range, writes URL, dims old data while loading, and loads hourly/realtime", async () => {
    let resolveNext!: (stats: SiteStats) => void;
    const statsMock = vi
      .fn()
      .mockResolvedValueOnce(makeStats("landing", TODAY - 29, TODAY, 10)) // initial stats
      .mockResolvedValueOnce(makeStats("landing", TODAY - 59, TODAY - 30, 8)) // initial previous
      .mockResolvedValueOnce(makeStats("landing", TODAY - (RETENTION_DAYS - 1), TODAY, 10)) // baseline
      .mockImplementationOnce(
        () =>
          new Promise<SiteStats>((resolve) => {
            resolveNext = resolve;
          }),
      ); // today stats (deferred)

    const client = makeClient({ stats: statsMock });
    const urls: string[] = [];
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: "rrkah-fqaaa-aaaaa-aaaaq-cai",
      signedIn: false,
      setUrl: (u) => urls.push(u),
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    await store.start();
    await flush();
    expect(store.getState().status).toBe("ready");
    const oldStats = store.getState().stats;

    // Switch to "today" -> hourly + loading stays true while old stats remain
    store.selectRange("today");
    expect(urls.at(-1)).toBe("/site/?id=landing&canister=rrkah-fqaaa-aaaaa-aaaaq-cai&range=today&metric=visitors");
    expect(store.getState().loading).toBe(true);
    expect(store.getState().stats).toBe(oldStats);
    expect(store.getState().previous).toBeNull();

    resolveNext(makeStats("landing", TODAY, TODAY, 12));
    await flush();
    expect(store.getState().loading).toBe(false);
    expect(store.getState().stats?.total.views).toBe(12);
    expect(store.getState().hours).toEqual([{ hour: TODAY * 24, views: 4, sessions: 3, visitors: 2, bounces: 0 }]);

    // Switch to "realtime" -> loads realtime minutes and schedules 30s realtime refresh
    statsMock.mockResolvedValueOnce(makeStats("landing", TODAY, TODAY, 15));
    store.selectRange("realtime");
    await flush();
    expect(urls.at(-1)).toBe("/site/?id=landing&canister=rrkah-fqaaa-aaaaa-aaaaq-cai&range=realtime&metric=visitors");
    expect(store.getState().realtime).toEqual({ live: 3, minutes: [{ minute: 100, views: 2, visitors: 1 }] });
    expect(store.getState().hours).toBeNull();
    expect(store.getState().previous).toBeNull();

    // Realtime refreshes on 30s timer when visible
    const updatedRealtime: Realtime = { live: 5, minutes: [{ minute: 101, views: 4, visitors: 2 }] };
    vi.mocked(client.realtime).mockResolvedValueOnce(updatedRealtime);
    await timers.fireAll(REALTIME_MS);
    expect(store.getState().realtime).toEqual(updatedRealtime);

    store.dispose();
  });

  it("handles custom range and writes from/to into the URL", async () => {
    const client = makeClient();
    const urls: string[] = [];
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: false,
      setUrl: (u) => urls.push(u),
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    await store.start();
    await flush();

    // Invalid ranges are ignored
    store.selectCustomRange(TODAY, TODAY - 1);
    store.selectCustomRange(TODAY - 5, TODAY + 1);
    store.selectCustomRange(TODAY - RETENTION_DAYS, TODAY);
    expect(urls).toEqual([]);

    // Valid custom range
    store.selectCustomRange(TODAY - 10, TODAY - 2);
    await flush();
    expect(store.getState().range).toBe("custom");
    expect(store.getState().from).toBe(TODAY - 10);
    expect(store.getState().to).toBe(TODAY - 2);
    expect(urls.at(-1)).toMatch(
      /^\/site\/\?id=landing&range=custom&from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}&metric=visitors$/,
    );

    // Same custom range is a no-op
    const countBefore = urls.length;
    store.selectCustomRange(TODAY - 10, TODAY - 2);
    expect(urls.length).toBe(countBefore);

    store.dispose();
  });

  it("updates metric and zone and writes URL without reloading stats", async () => {
    const client = makeClient();
    const urls: string[] = [];
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: false,
      setUrl: (u) => urls.push(u),
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    await store.start();
    await flush();
    const statsCalls = vi.mocked(client.stats).mock.calls.length;

    store.selectMetric("sessions");
    expect(store.getState().metric).toBe("sessions");
    expect(urls.at(-1)).toBe("/site/?id=landing&range=30d&metric=sessions");

    store.selectMetric("unknown-metric");
    expect(store.getState().metric).toBe("sessions");

    store.selectZone("utc");
    expect(store.getState().zone).toBe("utc");
    expect(urls.at(-1)).toBe("/site/?id=landing&range=30d&metric=sessions&tz=utc");

    store.selectZone("local");
    expect(store.getState().zone).toBe("local");
    expect(urls.at(-1)).toBe("/site/?id=landing&range=30d&metric=sessions");

    expect(vi.mocked(client.stats).mock.calls.length).toBe(statsCalls);
    store.dispose();
  });

  it("refreshes live count every 30s only while visible", async () => {
    let visible = true;
    const liveMock = vi.fn().mockResolvedValueOnce(4).mockResolvedValueOnce(9).mockResolvedValueOnce(12);
    const client = makeClient({ live: liveMock });
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: false,
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
      isVisible: () => visible,
    });

    await store.start();
    await flush();
    expect(store.getState().live).toBe(4);
    expect(liveMock).toHaveBeenCalledTimes(1);

    // Hidden: timer fires, does not call client.live, re-schedules
    visible = false;
    await timers.fireAll(LIVE_MS);
    expect(liveMock).toHaveBeenCalledTimes(1);
    expect(store.getState().live).toBe(4);

    // Visible again: timer fires and updates live count
    visible = true;
    await timers.fireAll(LIVE_MS);
    expect(liveMock).toHaveBeenCalledTimes(2);
    expect(store.getState().live).toBe(9);

    // Explicit refreshLive when visible
    await store.refreshLive();
    expect(store.getState().live).toBe(12);

    store.dispose();
  });

  it("polls the last two UTC days every 5s while waiting for the first visit", async () => {
    let hasVisits = false;
    let now = (TODAY + 1) * DAY_MS - POLL_MS;
    const client = makeClient({
      stats: vi.fn(async (site: string, from: number, to: number) => makeStats(site, from, to, hasVisits ? 5 : 0)),
    });
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: true,
      now: () => now,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    await store.start();
    await flush();
    expect(store.getState().status).toBe("waiting");
    expect(store.getState().stats).toBeNull();
    const stats = vi.mocked(client.stats);
    expect(stats).toHaveBeenCalledWith("landing", TODAY - (RETENTION_DAYS - 1), TODAY);
    stats.mockClear();

    now += POLL_MS;
    await timers.fireAll(POLL_MS);
    expect(stats.mock.calls).toEqual([["landing", TODAY, TODAY + 1]]);
    expect(store.getState().status).toBe("waiting");

    hasVisits = true;
    now += POLL_MS;
    await timers.fireAll(POLL_MS);
    expect(store.getState().status).toBe("ready");
    expect(store.getState().stats?.total.views).toBe(5);

    store.dispose();
  });

  it("skips waiting polls while hidden and checks immediately when visible", async () => {
    let visible = false;
    const stats = vi.fn(async (site: string, from: number, to: number) => makeStats(site, from, to, 0));
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client: makeClient({ stats }),
      site: "landing",
      canister: null,
      signedIn: true,
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
      isVisible: () => visible,
    });
    await store.start();
    stats.mockClear();

    for (let i = 0; i < 3; i++) await timers.fireAll(POLL_MS);
    expect(stats).not.toHaveBeenCalled();

    visible = true;
    await store.refreshLive();
    expect(stats.mock.calls).toEqual([["landing", TODAY - 1, TODAY]]);

    await timers.fireAll(POLL_MS);
    expect(stats).toHaveBeenCalledTimes(2);
    store.dispose();
  });

  it("backs off after five minutes of waiting and keeps polling at the cap", async () => {
    let now = NOW_MS;
    const stats = vi.fn(async (site: string, from: number, to: number) => makeStats(site, from, to, 0));
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client: makeClient({ stats }),
      site: "landing",
      canister: null,
      signedIn: true,
      now: () => now,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await store.start();
    stats.mockClear();

    for (let elapsed = POLL_MS; elapsed < POLL_FAST_MS; elapsed += POLL_MS) {
      now = NOW_MS + elapsed;
      await timers.fireAll(POLL_MS);
    }
    expect(stats).toHaveBeenCalledTimes(POLL_FAST_MS / POLL_MS - 1);
    stats.mockClear();

    const delays = [POLL_MS, 10000, 20000, 40000, POLL_MAX_MS, POLL_MAX_MS];
    for (const [index, delay] of delays.entries()) {
      now += delay;
      await timers.fireAll(delay);
      expect(stats).toHaveBeenCalledTimes(index + 1);
    }

    await store.start();
    stats.mockClear();
    now += POLL_MS;
    await timers.fireAll(POLL_MS);
    expect(stats).toHaveBeenCalledTimes(1);
    store.dispose();
  });

  it("refreshes Realtime Today stats every two minutes using the current UTC day", async () => {
    let now = (TODAY + 1) * DAY_MS - TODAY_MS;
    const client = makeClient();
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: false,
      search: "?range=realtime",
      now: () => now,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await store.start();
    const stats = vi.mocked(client.stats);
    stats.mockClear();

    for (let elapsed = REALTIME_MS; elapsed < TODAY_MS; elapsed += REALTIME_MS) {
      now += REALTIME_MS;
      await timers.fireAll(REALTIME_MS);
    }
    expect(stats).not.toHaveBeenCalled();

    const updated = makeStats("landing", TODAY + 1, TODAY + 1, 20);
    stats.mockResolvedValueOnce(updated);
    now += REALTIME_MS;
    await timers.fireAll(TODAY_MS);
    expect(stats.mock.calls).toEqual([["landing", TODAY + 1, TODAY + 1]]);
    expect(store.getState()).toMatchObject({ stats: updated, from: TODAY + 1, to: TODAY + 1, loading: false });

    stats.mockRejectedValueOnce(new Error("offline"));
    now += TODAY_MS;
    await timers.fireAll(TODAY_MS);
    expect(stats).toHaveBeenCalledTimes(2);
    expect(store.getState()).toMatchObject({ status: "ready", stats: updated });
    store.dispose();
  });

  it("skips Realtime Today refreshes while hidden and stops them when the range changes", async () => {
    let visible = false;
    const client = makeClient();
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: false,
      search: "?range=realtime",
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
      isVisible: () => visible,
    });
    await store.start();
    const stats = vi.mocked(client.stats);
    stats.mockClear();

    await timers.fireAll(TODAY_MS);
    expect(stats).not.toHaveBeenCalled();

    visible = true;
    await timers.fireAll(TODAY_MS);
    expect(stats.mock.calls).toEqual([["landing", TODAY, TODAY]]);

    store.selectRange("7d");
    await flush();
    stats.mockClear();
    await timers.fireAll(TODAY_MS);
    expect(stats).not.toHaveBeenCalled();
    store.dispose();
  });

  it("drops a late Today refresh after leaving and reentering Realtime", async () => {
    const client = makeClient();
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: false,
      search: "?range=realtime",
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await store.start();
    const late = deferred<SiteStats>();
    vi.mocked(client.stats).mockReturnValueOnce(late.promise);
    await timers.fireAll(TODAY_MS);
    expect(store.getState().loading).toBe(false);

    store.selectRange("7d");
    await flush();
    store.selectRange("realtime");
    await flush();
    const current = store.getState().stats;
    expect(store.getState().status).toBe("ready");

    late.resolve(makeStats("landing", TODAY, TODAY, 30));
    await flush();
    expect(store.getState().stats).toBe(current);
    store.dispose();
  });

  it("publishes the owner site menu after an early range selection without reloading the report", async () => {
    const client = makeClient();
    const sites = await client.listSites();
    const listing = deferred<typeof sites>();
    vi.mocked(client.listSites).mockReturnValueOnce(listing.promise);
    const notes = [{ day: TODAY, text: "New landing page" }];
    const storage = makeFakeStorage({ [storageKey("landing")]: JSON.stringify(notes) });
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: true,
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
      storage,
    });
    const starting = store.start();
    store.actions.selectRange("7d");
    await flush();
    const report = store.getState().stats;
    expect(report).toMatchObject({ from: TODAY - 6, to: TODAY });
    const stats = vi.mocked(client.stats);
    const calls = stats.mock.calls.length;

    const listener = vi.fn(() => store.getState().sites);
    store.subscribe(listener);
    listing.resolve(sites);
    await starting;
    expect(store.getState()).toMatchObject({
      sites: ["landing", "blog"],
      notes,
      owner: true,
      range: "7d",
      status: "ready",
    });
    expect(listener).toHaveReturnedWith(["landing", "blog"]);
    expect(store.getState().stats).toBe(report);
    expect(stats).toHaveBeenCalledTimes(calls);
    expect(client.live).toHaveBeenCalledWith("landing");
    store.dispose();
  });

  it("keeps the owner's missing-site result when an early range request resolves late", async () => {
    const client = makeClient();
    const sites = await client.listSites();
    const listing = deferred<typeof sites>();
    vi.mocked(client.listSites).mockReturnValueOnce(listing.promise);
    const range = deferred<SiteStats>();
    vi.mocked(client.stats).mockReturnValueOnce(range.promise);
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "ghost",
      canister: null,
      signedIn: true,
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    const starting = store.start();
    store.actions.selectRange("7d");
    listing.resolve(sites);
    await starting;
    range.resolve(makeStats("ghost", TODAY - 6, TODAY));
    await flush();

    expect(store.getState()).toMatchObject({ status: "not-found", stats: null });
    store.dispose();
  });

  it("enters waiting when an early range request for an empty owner site resolves before the listing", async () => {
    const client = makeClient({
      stats: vi.fn(async (site: string, from: number, to: number) => makeStats(site, from, to, 0)),
    });
    const sites = await client.listSites();
    const listing = deferred<typeof sites>();
    vi.mocked(client.listSites).mockReturnValueOnce(listing.promise);
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: true,
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    const starting = store.start();
    store.actions.selectRange("7d");
    await flush();
    expect(store.getState().status).toBe("loading");
    listing.resolve(sites);
    await starting;
    await flush();

    expect(store.getState()).toMatchObject({ range: "7d", owner: true, status: "waiting" });
    expect(client.stats).toHaveBeenCalledTimes(3);
    store.dispose();
  });

  it("sets not-found for unknown sites and error for failures, with retry", async () => {
    // Owner whose listSites does not include the site
    const ownerClient = makeClient();
    const timers = makeFakeTimers();
    const missingStore = createSiteStore({
      client: ownerClient,
      site: "ghost",
      canister: null,
      signedIn: true,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await missingStore.start();
    await flush();
    expect(missingStore.getState().status).toBe("not-found");
    expect(missingStore.getState().error).toBe("There is no site with this ID.");
    missingStore.dispose();

    // Public viewer getting unknown site from stats()
    const unknownClient = makeClient({
      stats: vi.fn(async () => {
        throw new Error("unknown site");
      }),
    });
    const unknownStore = createSiteStore({
      client: unknownClient,
      site: "ghost",
      canister: null,
      signedIn: false,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await unknownStore.start();
    await flush();
    expect(unknownStore.getState().status).toBe("not-found");
    expect(unknownStore.getState().error).toBe("There is no site with this ID.");
    unknownStore.dispose();

    // Error -> retry recovers
    const flakyStats = vi
      .fn()
      .mockRejectedValueOnce(new Error("not authorized"))
      .mockResolvedValue(makeStats("landing", TODAY - 29, TODAY, 8));
    const flakyClient = makeClient({ stats: flakyStats });
    const errStore = createSiteStore({
      client: flakyClient,
      site: "landing",
      canister: null,
      signedIn: false,
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await errStore.start();
    await flush();
    expect(errStore.getState().status).toBe("error");
    expect(errStore.getState().error).toBe("This site is not public. Sign in as an owner to see it.");

    errStore.retry();
    await flush();
    expect(errStore.getState().status).toBe("ready");
    expect(errStore.getState().stats?.total.views).toBe(8);
    errStore.dispose();
  });

  it("supports saveNote, dayTop caching, note range, and selectSite navigation", async () => {
    const client = makeClient();
    const timers = makeFakeTimers();
    const storage = makeFakeStorage();
    const navigated: string[] = [];
    const store = createSiteStore({
      client,
      site: "landing",
      canister: "rrkah-fqaaa-aaaaa-aaaaq-cai",
      signedIn: true,
      search: `?id=landing&range=note&day=${TODAY - 5}`,
      navigate: (u) => navigated.push(u),
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
      storage,
    });

    await store.start();
    await flush();
    expect(store.getState().range).toBe("note");
    expect(store.getState().day).toBe(TODAY - 5);
    expect(store.getState().from).toBe(TODAY - 12);
    expect(store.getState().to).toBe(TODAY + 2);

    // saveNote persists to storage and updates state
    expect(await store.saveNote(TODAY - 5, "shipped v2")).toEqual({});
    expect(store.getState().notes).toEqual([{ day: TODAY - 5, text: "shipped v2" }]);
    expect(store.getState().noteError).toBe("");

    // saveNote validation error sets noteError
    const bad = await store.saveNote(-1, "bad");
    expect(bad).toEqual({ error: "The date is not valid." });
    expect(store.getState().noteError).toBe("The date is not valid.");

    // dayTop caches past days, does not cache today
    const callsBefore = vi.mocked(client.stats).mock.calls.length;
    expect(await store.dayTop(TODAY - 2)).toEqual({ source: "x.com", page: "/" });
    expect(await store.dayTop(TODAY - 2)).toEqual({ source: "x.com", page: "/" });
    expect(vi.mocked(client.stats).mock.calls.length).toBe(callsBefore + 1);

    expect(await store.dayTop(TODAY)).toEqual({ source: "x.com", page: "/" });
    expect(await store.dayTop(TODAY)).toEqual({ source: "x.com", page: "/" });
    expect(vi.mocked(client.stats).mock.calls.length).toBe(callsBefore + 3);

    // selectSite navigates to the other site carrying params
    store.selectSite("blog");
    expect(navigated).toEqual([
      `/site/?id=blog&canister=rrkah-fqaaa-aaaaa-aaaaq-cai&range=note&metric=visitors&day=${TODAY - 5}`,
    ]);

    store.dispose();
  });

  it("blocks saveNote when not an owner", async () => {
    const client = makeClient();
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: false,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
      storage: makeFakeStorage(),
    });
    await store.start();
    await flush();
    expect(await store.saveNote(TODAY, "nope")).toEqual({ error: "Only owners can change notes." });
    store.dispose();
  });
});

describe("change sentence periods", () => {
  async function load(search: string, nowMs: number, client = makeClient()) {
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: "rrkah-fqaaa-aaaaa-aaaaq-cai",
      signedIn: true,
      search,
      now: () => nowMs,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await store.start();
    await flush();
    const state = store.getState();
    store.dispose();
    return { client, state };
  }
  const hourRows = (from: number, n: number): HourRow[] =>
    Array.from({ length: n }, (_, i) => ({ hour: from + i, views: 2, sessions: 2, visitors: 1, bounces: 0 }));
  const statsCalls = (c: FullClient) =>
    (c.stats as ReturnType<typeof vi.fn>).mock.calls.filter(([, f, t]) => t - f < 300);

  it("today compares the complete hours with the same hours of yesterday", async () => {
    const hourly = vi.fn(async (_s: string, from: number): Promise<HourRow[]> => hourRows(from, 24));
    const { client, state } = await load("?id=landing&range=today", NOW_MS, makeClient({ hourly }));
    expect(hourly).toHaveBeenCalledWith("landing", (TODAY - 1) * 24, (TODAY - 1) * 24 + 23);
    expect(statsCalls(client).some(([, f]) => f === TODAY - 1)).toBe(false);
    expect(state.previous?.total?.visitors).toBe(12);
    expect(state.current?.total?.visitors).toBe(12);
  });

  it("today has no previous before 01:00 UTC", async () => {
    const { client, state } = await load("?id=landing&range=today", TODAY * DAY_MS + 30 * 60000);
    expect(state.previous).toBeNull();
    expect(state.current).toBeNull();
    expect(client.hourly).toHaveBeenCalledTimes(1);
  });

  it("month to date loads the first days of the previous month", async () => {
    const first = Math.floor(Date.UTC(2026, 2, 1) / DAY_MS);
    const { client, state } = await load("?id=landing&range=mtd", (first + 9) * DAY_MS + 3600000);
    const prevFirst = Math.floor(Date.UTC(2026, 1, 1) / DAY_MS);
    expect(client.stats).toHaveBeenCalledWith("landing", prevFirst, prevFirst + 9);
    expect(state.previous).not.toBeNull();
    expect(state.current).toBeNull();
  });

  it("12m and a long custom range load no previous period", async () => {
    const a = await load("?id=landing&range=12m", NOW_MS);
    expect(a.state.previous).toBeNull();
    expect(a.client.stats).not.toHaveBeenCalledWith("landing", TODAY - 729, TODAY - 365);
    const b = await load(`?id=landing&range=custom&from=${isoOfDay(TODAY - 299)}&to=${isoOfDay(TODAY)}`, NOW_MS);
    expect(b.state.previous).toBeNull();
    expect(b.client.stats).not.toHaveBeenCalledWith("landing", TODAY - 598, TODAY - 300);
  });
});
