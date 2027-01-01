import { describe, expect, it, vi } from "vitest";
import type { NoteStorage } from "../lib/notes.ts";
import { FILTER_RANGE_TOO_LARGE } from "../lib/errors.ts";
import {
  type DayRow,
  dayOfIso,
  type FullClient,
  type HourRow,
  isoOfDay,
  type Realtime,
  type SiteTimeZone,
} from "../lib/shared.ts";
import { dayHours, UTC_SITE_ZONE } from "../lib/site-zone.ts";
import { zoneOffsets } from "../lib/zone-offsets.ts";
import {
  createSiteStore,
  LIVE_MS,
  POLL_FAST_FOR_MS,
  POLL_MS,
  POLL_SLOW_MS,
  REALTIME_MS,
  RETENTION_DAYS,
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
    countries: [],
    events: [],
    eventDays: [],
    durations: [],
    rejected: 0,
    engagement: [],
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

function makeClient(overrides: Partial<FullClient> = {}): FullClient {
  return {
    version: vi.fn(async () => "0.1.0"),
    stats: vi.fn(async (site: string, from: number, to: number) => makeStats(site, from, to, 10)),
    filteredStats: vi.fn(async () => {
      throw new Error("not used");
    }),
    conversions: vi.fn(async (_site: string, from: number) => ({
      firstDay: from,
      partial: false,
      visitors: 10,
      goals: [],
    })),
    eventProps: vi.fn(async (_site: string, from: number) => ({ firstDay: from, partial: false, props: [] })),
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
    resources: vi.fn(async () => ({
      cycles: 0,
      stableMemoryBytes: 0,
      memoryBytes: 0,
      memoryLimitBytes: null,
      lowMemory: null,
    })),
    setPathPatterns: vi.fn(async () => {}),
    listGoals: vi.fn(async () => []),
    setGoals: vi.fn(async () => {}),
    listFunnels: vi.fn(async () => []),
    funnel: vi.fn(async () => ({ firstDay: null, partial: false, visitors: [] })),
    setFunnels: vi.fn(async () => {}),
    listViewers: vi.fn(async () => []),
    addViewer: vi.fn(async () => {}),
    removeViewer: vi.fn(async () => {}),
    hasOwner: vi.fn(async () => true),
    claimOwner: vi.fn(async () => {}),
    printSetupCode: vi.fn(async () => {}),
    createInvite: vi.fn(async () => ({ id: 1, secret: "", expiresAt: 0 })),
    listInvites: vi.fn(async () => []),
    revokeInvite: vi.fn(async () => {}),
    acceptInvite: vi.fn(async () => ({ role: "owner" as const, used: true })),
    siteTimeZone: vi.fn(async () => ({ zone: "UTC", offsets: [{ from: 0, minutes: 0 }], setAt: null, since: null })),
    setSiteTimeZone: vi.fn(async () => {}),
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
    expect(s.compare).toEqual({ mode: "previous" });
    expect(s.compared).toMatchObject({ from: TODAY - 13, to: TODAY - 7, label: "the 7 days before" });
    expect(s.previous?.total?.views).toBe(10);
    expect(s.previousRows).toEqual({
      kind: "days",
      from: TODAY - 13,
      to: TODAY - 7,
      days: [{ day: TODAY - 7, views: 10, sessions: 10, visitors: 10, bounces: 0 }],
      durations: [],
    });
    expect(s.current).toBeNull();
    expect(s.baseline).toEqual([{ day: TODAY, views: 10, sessions: 10, visitors: 10, bounces: 0 }]);
    expect(s.notes).toEqual([{ day: 20495, text: "launch" }]);
    expect(listener).toHaveBeenCalled();

    // Baseline called with retention range
    expect(client.stats).toHaveBeenCalledWith("landing", TODAY - (RETENTION_DAYS - 1), TODAY);
    store.dispose();
  });

  it.each(["year", "off"] as const)("reads compare=%s on start", async (mode) => {
    const client = makeClient();
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: false,
      search: `?range=7d&compare=${mode}`,
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await store.start();
    expect(store.getState().compare).toEqual({ mode });
    expect(client.stats).toHaveBeenCalledWith("landing", TODAY - 6, TODAY);
    if (mode === "year") {
      expect(client.stats).toHaveBeenCalledWith("landing", TODAY - 370, TODAY - 364);
      expect(store.getState().compared).toMatchObject({ from: TODAY - 370, to: TODAY - 364 });
    } else {
      // The current report and the independent retention baseline are the only reads.
      expect(vi.mocked(client.stats).mock.calls).toEqual([
        ["landing", TODAY - 6, TODAY],
        ["landing", TODAY - (RETENTION_DAYS - 1), TODAY],
      ]);
      expect(store.getState().previous).toBeNull();
      expect(store.getState().compared).toBeNull();
    }
    store.dispose();
  });

  it("writes comparison after the other parameters and reloads on change", async () => {
    const client = makeClient();
    const setUrl = vi.fn();
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: false,
      search: "?range=7d",
      setUrl,
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await store.start();
    vi.mocked(client.stats).mockClear();
    store.selectCompare({ mode: "previous" });
    expect(setUrl).not.toHaveBeenCalled();
    expect(client.stats).not.toHaveBeenCalled();
    store.selectCompare({ mode: "year" });
    expect(setUrl).toHaveBeenLastCalledWith("/site/?id=landing&range=7d&metric=visitors&compare=year");
    expect(store.getState()).toMatchObject({ loading: true, previous: null, compared: null });
    await flush();
    expect(client.stats).toHaveBeenCalledWith("landing", TODAY - 370, TODAY - 364);
    expect(store.getState().compared?.label).toBe("the same days last year");
    store.selectCompare({ mode: "previous" });
    expect(setUrl).toHaveBeenLastCalledWith("/site/?id=landing&range=7d&metric=visitors");
    await flush();
    expect(store.getState().compared?.label).toBe("the 7 days before");
    store.dispose();
  });

  it("reads and updates the dates of a custom comparison", async () => {
    const client = makeClient();
    const setUrl = vi.fn();
    const timers = makeFakeTimers();
    const from = dayOfIso("2026-09-13") as number;
    const to = dayOfIso("2026-10-12") as number;
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: false,
      search: "?range=7d&compare=2026-09-13..2026-10-12",
      setUrl,
      now: () => Date.parse("2026-12-06T12:00:00Z"),
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    await store.start();
    expect(store.getState()).toMatchObject({
      compare: { mode: "custom", from, to },
      compared: { kind: "days", from, to, dates: "Sep 13 – Oct 12" },
    });
    expect(client.stats).toHaveBeenCalledWith("landing", from, to);

    vi.mocked(client.stats).mockClear();
    store.selectCompare({ mode: "custom", from, to });
    expect(setUrl).not.toHaveBeenCalled();
    expect(client.stats).not.toHaveBeenCalled();

    store.selectCompare({ mode: "custom", from: from + 1, to });
    expect(setUrl).toHaveBeenLastCalledWith(
      "/site/?id=landing&range=7d&metric=visitors&compare=2026-09-14..2026-10-12",
    );
    await flush();
    expect(client.stats).toHaveBeenCalledWith("landing", from + 1, to);
    expect(store.getState().compared?.dates).toBe("Sep 14 – Oct 12");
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
    expect(store.getState().previousRows).toBeNull();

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
    expect(store.getState().previousRows).toBeNull();

    // Realtime refreshes on 30s timer when visible
    const updatedRealtime: Realtime = { live: 5, minutes: [{ minute: 101, views: 4, visitors: 2 }] };
    vi.mocked(client.realtime).mockResolvedValueOnce(updatedRealtime);
    statsMock.mockResolvedValueOnce(makeStats("landing", TODAY, TODAY, 20));
    await timers.fireAll(REALTIME_MS);
    expect(store.getState().realtime).toEqual(updatedRealtime);
    // The Today (UTC) tiles refresh with the chart, without dimming
    expect(store.getState().stats?.total.views).toBe(20);
    expect(store.getState().loading).toBe(false);

    store.dispose();
  });

  it("refreshes today's stats with the realtime chart and keeps old stats if stats fails", async () => {
    const client = makeClient();
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: false,
      search: "?id=landing&range=realtime",
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await store.start();
    await flush();
    expect(store.getState().status).toBe("ready");
    expect(store.getState().stats?.total.views).toBe(10);

    const next: Realtime = { live: 5, minutes: [{ minute: 101, views: 4, visitors: 2 }] };
    vi.mocked(client.realtime).mockResolvedValueOnce(next);
    vi.mocked(client.stats).mockResolvedValueOnce(makeStats("landing", TODAY, TODAY, 21));
    await timers.fireAll(REALTIME_MS);
    expect(client.stats).toHaveBeenLastCalledWith("landing", TODAY, TODAY);
    expect(store.getState().stats?.total.views).toBe(21);
    expect(store.getState().from).toBe(TODAY);
    expect(store.getState().to).toBe(TODAY);
    expect(store.getState().realtime).toEqual(next);
    expect(store.getState().loading).toBe(false);

    const failed = store.getState().stats;
    const next2: Realtime = { live: 6, minutes: [{ minute: 102, views: 1, visitors: 1 }] };
    vi.mocked(client.realtime).mockResolvedValueOnce(next2);
    vi.mocked(client.stats).mockRejectedValueOnce(new Error("boom"));
    await timers.fireAll(REALTIME_MS);
    expect(store.getState().stats).toBe(failed);
    expect(store.getState().realtime).toEqual(next2);
    expect(store.getState().status).toBe("ready");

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

    expect(store.getState().view).toBe("time");
    store.selectView("hours");
    expect(store.getState().view).toBe("hours");
    expect(urls.at(-1)).toBe("/site/?id=landing&range=30d&metric=sessions&view=hours");
    expect(await store.hourly(10, 20)).toEqual([{ hour: 10, views: 4, sessions: 3, visitors: 2, bounces: 0 }]);
    expect(client.hourly).toHaveBeenLastCalledWith("landing", 10, 20);
    store.selectView("time");
    expect(urls.at(-1)).toBe("/site/?id=landing&range=30d&metric=sessions");

    expect(vi.mocked(client.stats).mock.calls.length).toBe(statsCalls);
    store.dispose();
  });

  it("marks a period before that could not be read", async () => {
    const client = makeClient({
      stats: vi.fn(async (site: string, from: number, to: number) => {
        if (to === TODAY - 7) throw new Error("read failed");
        return makeStats(site, from, to, 10);
      }),
    });
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: "rrkah-fqaaa-aaaaa-aaaaq-cai",
      signedIn: true,
      search: "?id=landing&range=7d",
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await store.start();
    await flush();
    expect(store.getState().status).toBe("ready");
    expect(store.getState().compared).toBeNull();
    expect(store.getState().previousUnread).toBe(true);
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

  it("enters waiting status for owner site with no data and polls every 5s until data arrives", async () => {
    let hasVisits = false;
    const client = makeClient({
      stats: vi.fn(async (site: string, from: number, to: number) => makeStats(site, from, to, hasVisits ? 5 : 0)),
    });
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

    await store.start();
    await flush();
    expect(store.getState().status).toBe("waiting");
    expect(store.getState().stats).toBeNull();

    // First poll: still empty, asks only for the last two days
    await timers.fireAll(POLL_MS);
    expect(store.getState().status).toBe("waiting");
    expect(client.stats).toHaveBeenLastCalledWith("landing", TODAY - 1, TODAY);

    // Second poll: data arrives -> transitions to ready
    hasVisits = true;
    await timers.fireAll(POLL_MS);
    expect(store.getState().status).toBe("ready");
    expect(store.getState().stats?.total.views).toBe(5);

    store.dispose();
  });

  it("does not poll while hidden and polls again when visible", async () => {
    let visible = false;
    const client = makeClient({
      stats: vi.fn(async (site: string, from: number, to: number) => makeStats(site, from, to, 0)),
    });
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: true,
      now: () => NOW_MS,
      isVisible: () => visible,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await store.start();
    await flush();
    expect(store.getState().status).toBe("waiting");
    const calls = vi.mocked(client.stats).mock.calls.length;

    await timers.fireAll(POLL_MS);
    expect(vi.mocked(client.stats).mock.calls.length).toBe(calls);
    expect([...timers.scheduled.values()].some((t) => t.ms === POLL_MS)).toBe(true);

    visible = true;
    await timers.fireAll(POLL_MS);
    expect(vi.mocked(client.stats).mock.calls.length).toBe(calls + 1);
    expect(client.stats).toHaveBeenLastCalledWith("landing", TODAY - 1, TODAY);
    store.dispose();
  });

  it("slows the waiting poll after POLL_FAST_FOR_MS", async () => {
    let nowMs = NOW_MS;
    const client = makeClient({
      stats: vi.fn(async (site: string, from: number, to: number) => makeStats(site, from, to, 0)),
    });
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: true,
      now: () => nowMs,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await store.start();
    await flush();
    expect(store.getState().status).toBe("waiting");
    expect([...timers.scheduled.values()].some((t) => t.ms === POLL_MS)).toBe(true);

    nowMs += POLL_FAST_FOR_MS;
    await timers.fireAll(POLL_MS);
    expect([...timers.scheduled.values()].some((t) => t.ms === POLL_SLOW_MS)).toBe(true);
    expect([...timers.scheduled.values()].some((t) => t.ms === POLL_MS)).toBe(false);
    store.dispose();
  });

  it("keeps the site menu when a range is selected before the site list answers", async () => {
    for (const signedIn of [true, false]) {
      let resolveList!: (v: never) => void;
      const pending = new Promise<never>((resolve) => {
        resolveList = resolve;
      });
      const client = makeClient(
        signedIn ? { listSites: vi.fn(() => pending) } : { listPublicSites: vi.fn(() => pending) },
      );
      const timers = makeFakeTimers();
      const store = createSiteStore({
        client,
        site: "landing",
        canister: null,
        signedIn,
        now: () => NOW_MS,
        setTimer: timers.setTimer,
        clearTimer: timers.clearTimer,
      });
      const started = store.start();
      store.selectRange("7d");
      await flush();
      const before = vi.mocked(client.stats).mock.calls.length;
      resolveList((signedIn ? [{ id: "landing", origins: [], isPublic: true }] : ["landing"]) as never);
      await started;
      await flush();

      const s = store.getState();
      expect(s.sites).toEqual(["landing"]);
      expect(s.owner).toBe(signedIn || undefined);
      expect(s.range).toBe("7d");
      expect(s.status).toBe("ready");
      const after = vi.mocked(client.stats).mock.calls.slice(before);
      expect(after.some(([, from, to]) => to - from === 29)).toBe(false);
      store.dispose();
    }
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
    expect(errStore.getState().error).toBe("This site is private. Sign in to see it.");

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

describe("first wave of the start", () => {
  function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }
  const UTC = { zone: "UTC", offsets: [{ from: 0, minutes: 0 }], setAt: null, since: null };
  const BERLIN = { zone: "Europe/Berlin", offsets: [{ from: 0, minutes: 120 }], setAt: null, since: null };
  const LISTED = [{ id: "landing", origins: ["https://example.com"], isPublic: true }];

  // The zone and the site list answer only when the test says so. `views()` gives the views of each stats answer.
  function open(
    search: string,
    { signedIn = true, overrides = {} as Partial<FullClient>, views = (): number => 10 } = {},
  ) {
    const zone = deferred<SiteTimeZone>();
    const sites = deferred<typeof LISTED>();
    const client = makeClient({
      siteTimeZone: vi.fn(() => zone.promise),
      listSites: vi.fn(() => sites.promise),
      stats: vi.fn(async (site: string, from: number, to: number) => makeStats(site, from, to, views())),
      ...overrides,
    });
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn,
      search,
      now: () => NOW_MS,
      setTimer: () => 0,
      clearTimer: () => {},
    });
    const seen: (number | null)[] = [];
    store.subscribe(() => seen.push(store.getState().stats?.total.views ?? null));
    return { client, store, zone, sites, seen };
  }
  const statsCalls = (client: FullClient) => vi.mocked(client.stats).mock.calls.map(([, from, to]) => `${from}-${to}`);
  const MAIN = `${TODAY - 6}-${TODAY}`;
  const BEFORE = `${TODAY - 13}-${TODAY - 7}`;
  const BASELINE = `${TODAY - (RETENTION_DAYS - 1)}-${TODAY}`;

  it("sends the queries of the first view before the zone and the site list answer", async () => {
    const funnels = [{ name: "Signup", steps: [] }] as unknown as Awaited<ReturnType<FullClient["listFunnels"]>>;
    const { client, store, zone, sites, seen } = open("?id=landing&range=7d", {
      overrides: { listFunnels: vi.fn(async () => funnels) },
    });
    const done = store.start();
    // The funnel query waits for the list of funnels and for the lazy funnel helpers.
    await vi.waitFor(() => expect(client.funnel).toHaveBeenCalled());

    expect(statsCalls(client).sort()).toEqual([MAIN, BEFORE, BASELINE].sort());
    expect(client.conversions).toHaveBeenCalledWith("landing", TODAY - 6, TODAY, []);
    expect(client.live).toHaveBeenCalledTimes(1);
    expect(client.listFunnels).toHaveBeenCalledTimes(1);
    expect(client.funnel).toHaveBeenCalledWith("landing", "Signup", TODAY - 6, TODAY, []);
    // No guessed number shows while the zone is not known.
    expect(store.getState().status).toBe("loading");
    expect(seen.every((views) => views === null)).toBe(true);

    sites.resolve(LISTED);
    zone.resolve(UTC);
    await done;
    await flush();

    const s = store.getState();
    expect(s.status).toBe("ready");
    expect(s.stats?.total.views).toBe(10);
    expect(s.previous?.total?.views).toBe(10);
    expect(s.baseline).toHaveLength(1);
    expect(s.live).toBe(7);
    expect(s.goals.status).toBe("ready");
    expect(s.funnels).toMatchObject({ selected: "Signup", status: "ready" });
    // The zone is UTC: the store uses the answers, and asks no query a second time.
    expect(statsCalls(client)).toHaveLength(3);
    expect(client.conversions).toHaveBeenCalledTimes(1);
    expect(client.funnel).toHaveBeenCalledTimes(1);
    expect(client.live).toHaveBeenCalledTimes(1);
    store.dispose();
  });

  it("sends the hour queries of today in the first wave", async () => {
    const { client, store, zone, sites } = open("?id=landing&range=today", { signedIn: false });
    const done = store.start();
    await flush();
    const shown = dayHours(UTC.offsets, TODAY);
    const before = dayHours(UTC.offsets, TODAY - 1);
    expect(client.hourly).toHaveBeenCalledWith("landing", shown.fromHour, shown.toHour);
    expect(client.hourly).toHaveBeenCalledWith("landing", before.fromHour, before.toHour);
    sites.resolve(LISTED);
    zone.resolve(UTC);
    await done;
    await flush();
    expect(store.getState().status).toBe("ready");
    expect(client.hourly).toHaveBeenCalledTimes(2);
    expect(statsCalls(client)).toEqual([`${TODAY}-${TODAY}`]);
    store.dispose();
  });

  it("drops the answers of the UTC guess when the site has another zone", async () => {
    let zoneKnown = false;
    const { client, store, zone, sites, seen } = open("?id=landing&range=7d", { views: () => (zoneKnown ? 10 : 99) });
    const done = store.start();
    await flush();
    expect(statsCalls(client)).toHaveLength(3);

    zoneKnown = true;
    sites.resolve(LISTED);
    zone.resolve(BERLIN);
    await done;
    await flush();

    const s = store.getState();
    expect(s.status).toBe("ready");
    expect(s.siteZone).toEqual(BERLIN);
    expect(s.stats?.total.views).toBe(10);
    expect(s.previous?.total?.views).toBe(10);
    expect(s.baseline?.[0].views).toBe(10);
    expect(seen).not.toContain(99);
    // Each query went out again with the zone of the site.
    expect(statsCalls(client)).toHaveLength(6);
    expect(client.conversions).toHaveBeenCalledTimes(2);
    expect(client.live).toHaveBeenCalledTimes(2);
    store.dispose();
  });

  it("does not say that an identity is not an owner before the canister says it", async () => {
    for (const [answer, owner] of [
      [async () => [{ id: "landing", origins: [], isPublic: true }], true],
      [() => Promise.reject(new Error("not an owner")), false],
      [() => Promise.reject(new Error("Failed to fetch")), undefined],
    ] as const) {
      const client = makeClient({ listSites: vi.fn(answer) as never });
      const store = createSiteStore({ client, site: "landing", canister: null, signedIn: true, now: () => NOW_MS });
      const seen: unknown[] = [store.getState().owner];
      store.subscribe(() => seen.push(store.getState().owner));
      await store.start();
      expect([...new Set(seen)]).toEqual([...new Set([undefined, owner])]);
      expect(store.getState().status).toBe("ready");
      store.dispose();
    }
  });

  it("shows not-found and no guessed data when the owner does not have the site", async () => {
    const { client, store, zone, sites, seen } = open("?id=landing&range=7d");
    const done = store.start();
    await flush();
    sites.resolve([{ id: "blog", origins: [], isPublic: false }]);
    zone.resolve(UTC);
    await done;
    await flush();
    expect(store.getState()).toMatchObject({ status: "not-found", stats: null, live: null, baseline: null });
    expect(seen.every((views) => views === null)).toBe(true);
    expect(statsCalls(client)).toHaveLength(3);
    store.dispose();
  });

  it("gives the error of a warm query to the first load", async () => {
    const { store, zone } = open("?id=landing&range=7d", {
      signedIn: false,
      overrides: {
        stats: vi.fn(async () => {
          throw new Error("unknown site");
        }),
      },
    });
    const done = store.start();
    await flush();
    zone.resolve(UTC);
    await done;
    await flush();
    expect(store.getState().status).toBe("not-found");
    store.dispose();
  });

  it("drops the warm answers when the page goes to another site during the start", async () => {
    const { store, zone, sites, seen } = open("?id=landing&range=7d");
    const done = store.start();
    await flush();
    store.subscribe(() => seen.push(store.getState().stats?.total.views ?? null));
    store.dispose();
    sites.resolve(LISTED);
    zone.resolve(UTC);
    await done;
    await flush();
    expect(store.getState().stats).toBeNull();
    expect(store.getState().live).toBeNull();
  });

  it("asks again when the range changes during the start", async () => {
    let late = false;
    const { client, store, zone, sites } = open("?id=landing&range=7d", { views: () => (late ? 10 : 99) });
    const done = store.start();
    await flush();
    late = true;
    store.selectRange("30d");
    sites.resolve(LISTED);
    zone.resolve(UTC);
    await done;
    await flush();
    const s = store.getState();
    expect(s.status).toBe("ready");
    expect(s.from).toBe(TODAY - 29);
    expect(s.stats?.total.views).toBe(10);
    expect(statsCalls(client)).toContain(`${TODAY - 29}-${TODAY}`);
    // The baseline has the same days in each range, but the store does not keep the warm answer for later.
    expect(s.baseline?.[0].views).toBe(10);
    store.dispose();
  });

  it("uses a warm answer one time only", async () => {
    const { client, store, zone, sites } = open("?id=landing&range=7d");
    const done = store.start();
    sites.resolve(LISTED);
    zone.resolve(UTC);
    await done;
    await flush();
    expect(statsCalls(client)).toHaveLength(3);
    store.selectRange("30d");
    await flush();
    store.selectRange("7d");
    await flush();
    expect(statsCalls(client).filter((call) => call === MAIN)).toHaveLength(2);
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
    const fromHour = (TODAY - 1) * 24;
    const hourly = vi.fn(async (_s: string, from: number): Promise<HourRow[]> => hourRows(from, 24));
    const { client, state } = await load("?id=landing&range=today", NOW_MS, makeClient({ hourly }));
    expect(hourly).toHaveBeenCalledWith("landing", fromHour, fromHour + 23);
    expect(statsCalls(client).some(([, f]) => f === TODAY - 1)).toBe(false);
    expect(state.previous?.total?.visitors).toBe(12);
    expect(state.previousRows).toEqual({ kind: "hours", day: TODAY - 1, fromHour, hours: hourRows(fromHour, 24) });
    expect(state.current?.total?.visitors).toBe(12);
  });

  it("does not draw missing hourly data for a year comparison", async () => {
    const client = makeClient({
      hourly: vi.fn(async (_site, fromHour) => (fromHour === TODAY * 24 ? hourRows(fromHour, 12) : [])),
    });
    const { state } = await load("?range=today&compare=year", NOW_MS, client);
    expect(client.hourly).toHaveBeenCalledWith("landing", (TODAY - 364) * 24, (TODAY - 364) * 24 + 23);
    expect(state).toMatchObject({ compared: null, previous: null, previousRows: null });
  });

  it("today has no previous before 01:00 UTC", async () => {
    const { client, state } = await load("?id=landing&range=today", TODAY * DAY_MS + 30 * 60000);
    expect(state.previous).toBeNull();
    expect(state.previousRows).toBeNull();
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
    expect(a.state.previousRows).toBeNull();
    expect(a.client.stats).not.toHaveBeenCalledWith("landing", TODAY - 729, TODAY - 365);
    const b = await load(`?id=landing&range=custom&from=${isoOfDay(TODAY - 299)}&to=${isoOfDay(TODAY)}`, NOW_MS);
    expect(b.state.previous).toBeNull();
    expect(b.state.previousRows).toBeNull();
    expect(b.client.stats).not.toHaveBeenCalledWith("landing", TODAY - 598, TODAY - 300);
  });
});

describe("site filters", () => {
  const PATH = { dimension: "path", keys: ["/docs/"] } as const;

  function makeFiltered(site: string, from: number, to: number, overrides: Record<string, unknown> = {}) {
    const { eventDays: _e, rejected: _r, ...base } = makeStats(site, from, to, 5);
    return {
      ...base,
      firstDay: from,
      partial: false,
      hours: [] as HourRow[],
      ...overrides,
    };
  }

  async function open(search: string, overrides: Partial<FullClient> = {}, nowMs = NOW_MS, signedIn = false) {
    const client = makeClient({
      filteredStats: vi.fn(async (site: string, from: number, to: number) => makeFiltered(site, from, to)),
      ...overrides,
    });
    const urls: string[] = [];
    const navs: string[] = [];
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn,
      search,
      setUrl: (u) => urls.push(u),
      navigate: (u) => navs.push(u),
      now: () => nowMs,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await store.start();
    await flush();
    return { client, store, urls, navs };
  }

  it("keeps the last good report when a later load fails, and loads again on retry", async () => {
    let fail = false;
    const real = makeClient().stats;
    const stats = vi.fn(async (site: string, from: number, to: number) => {
      if (fail) throw new Error("stats unavailable");
      return real(site, from, to);
    });
    const { store } = await open("?id=landing&range=30d", { stats });
    const before = store.getState().stats;
    expect(before).not.toBeNull();

    fail = true;
    store.selectRange("7d");
    await flush();
    await flush();
    expect(store.getState()).toMatchObject({ status: "ready", loading: true, failed: "stats unavailable" });
    expect(store.getState().stats).toBe(before);

    fail = false;
    store.retry();
    await flush();
    await flush();
    expect(store.getState()).toMatchObject({ status: "ready", loading: false, failed: "" });
    expect(store.getState().stats).not.toBe(before);
    store.dispose();
  });

  it("reads filters from the search and ignores invalid values", async () => {
    const { store } = await open("?id=landing&range=7d&f.path=/docs/&f.device=%01");
    expect(store.getState().filters).toEqual([PATH]);
    expect(
      createSiteStore({ client: null, site: "a", canister: null, signedIn: false, search: "?f.path=/x" }).getState()
        .filters,
    ).toEqual([{ dimension: "path", keys: ["/x"] }]);
    store.dispose();
  });

  it("setFilter writes the address and reads filtered_stats instead of stats", async () => {
    const { client, store, urls } = await open("?id=landing&range=7d");
    vi.mocked(client.stats).mockClear();
    store.setFilter({ dimension: "path", keys: ["/docs/"] });
    await flush();
    expect(urls.at(-1)).toContain("f.path=%2Fdocs%2F");
    expect(client.filteredStats).toHaveBeenCalledWith("landing", TODAY - 6, TODAY, [PATH]);
    expect(client.stats).not.toHaveBeenCalledWith("landing", TODAY - 6, TODAY);
    const s = store.getState();
    expect(s.filterInfo).toEqual({ firstDay: TODAY - 6, partial: false, clipped: false });
    expect(s.stats?.eventDays).toEqual([]);
    expect(s.stats?.rejected).toBe(0);
    // setting the same filter again does nothing
    const calls = vi.mocked(client.filteredStats).mock.calls.length;
    store.setFilter({ dimension: "path", keys: ["/docs/"] });
    await flush();
    expect(vi.mocked(client.filteredStats).mock.calls.length).toBe(calls);
    store.dispose();
  });

  it("keeps filters in the address on a range change; remove and clear go back to stats", async () => {
    const { client, store, urls } = await open("?id=landing&range=7d&f.path=/docs/&f.os=iOS");
    store.selectRange("30d");
    await flush();
    expect(urls.at(-1)).toContain("f.path=%2Fdocs%2F&f.os=iOS");
    store.removeFilter("os");
    await flush();
    expect(store.getState().filters).toEqual([PATH]);
    expect(urls.at(-1)).not.toContain("f.os");
    vi.mocked(client.stats).mockClear();
    store.clearFilters();
    await flush();
    expect(store.getState().filters).toEqual([]);
    expect(store.getState().filterInfo).toBeNull();
    expect(client.stats).toHaveBeenCalledWith("landing", TODAY - 29, TODAY);
    expect(urls.at(-1)).not.toContain("f.");
    store.dispose();
  });

  it("does not read filtered_stats in Realtime but keeps the filters in the address", async () => {
    const { client, store, urls } = await open("?id=landing&range=realtime&f.path=/docs/");
    expect(client.realtime).toHaveBeenCalled();
    expect(client.stats).toHaveBeenCalled();
    expect(client.filteredStats).not.toHaveBeenCalled();
    expect(store.getState().filterInfo).toBeNull();
    store.setFilter({ dimension: "os", keys: ["iOS"] });
    await flush();
    expect(client.filteredStats).not.toHaveBeenCalled();
    expect(urls.at(-1)).toContain("f.path=%2Fdocs%2F&f.os=iOS");
    store.dispose();
  });

  it("uses the hours of the result for Today and makes no hourly call", async () => {
    const hours = [{ hour: TODAY * 24, views: 9, sessions: 9, visitors: 9, bounces: 0 }];
    const { client, store } = await open("?id=landing&range=today&f.path=/docs/", {
      filteredStats: vi.fn(async (site: string, from: number, to: number) => makeFiltered(site, from, to, { hours })),
    });
    expect(client.hourly).not.toHaveBeenCalled();
    expect(store.getState().hours).toEqual(hours);
    store.dispose();
  });

  it("starts the chart at firstDay and marks the range clipped", async () => {
    const { store } = await open("?id=landing&range=7d&f.path=/docs/", {
      filteredStats: vi.fn(async (site: string, from: number, to: number) =>
        makeFiltered(site, from, to, { firstDay: TODAY - 2, partial: true }),
      ),
    });
    const s = store.getState();
    expect(s.from).toBe(TODAY - 2);
    expect(s.stats?.from).toBe(TODAY - 2);
    expect(s.filterInfo).toEqual({ firstDay: TODAY - 2, partial: true, clipped: true });
    store.dispose();
  });

  it("marks 12m clipped and a null firstDay clipped", async () => {
    const a = await open("?id=landing&range=12m&f.path=/docs/");
    expect(a.store.getState().filterInfo?.clipped).toBe(true);
    const b = await open("?id=landing&range=7d&f.path=/docs/", {
      filteredStats: vi.fn(async (site: string, from: number, to: number) =>
        makeFiltered(site, from, to, { firstDay: null }),
      ),
    });
    expect(b.store.getState().filterInfo).toEqual({ firstDay: null, partial: false, clipped: true });
    expect(b.store.getState().from).toBe(TODAY - 6);
    a.store.dispose();
    b.store.dispose();
  });

  it("loads the previous period with filtered_stats, or shows no change before firstDay", async () => {
    const a = await open("?id=landing&range=7d&f.path=/docs/", {
      filteredStats: vi.fn(async (site: string, from: number, to: number) =>
        makeFiltered(site, from, to, { firstDay: TODAY - 20 }),
      ),
    });
    expect(a.client.filteredStats).toHaveBeenCalledWith("landing", TODAY - 13, TODAY - 7, [PATH]);
    expect(a.store.getState().previous?.total?.views).toBe(5);
    expect(a.store.getState().previousRows?.kind).toBe("days");
    const b = await open("?id=landing&range=7d&f.path=/docs/", {
      filteredStats: vi.fn(async (site: string, from: number, to: number) =>
        makeFiltered(site, from, to, { firstDay: TODAY - 6 }),
      ),
    });
    expect(b.client.filteredStats).toHaveBeenCalledTimes(1);
    expect(b.store.getState().previous).toBeNull();
    expect(b.store.getState().previousRows).toBeNull();
    expect(b.store.getState().current).toBeNull();
    a.store.dispose();
    b.store.dispose();
  });

  it("loads a year comparison with the same filters if the range is available", async () => {
    const { client, store, urls } = await open("?id=landing&range=7d&f.path=/docs/", {
      filteredStats: vi.fn(async (site: string, from: number, to: number) =>
        makeFiltered(site, from, to, { firstDay: TODAY - 380 }),
      ),
    });
    store.selectCompare({ mode: "year" });
    await flush();
    expect(urls.at(-1)).toMatch(/&f.path=.*&compare=year$/);
    expect(client.filteredStats).toHaveBeenCalledWith("landing", TODAY - 370, TODAY - 364, [PATH]);
    expect(store.getState().compared).toMatchObject({ from: TODAY - 370, to: TODAY - 364 });
    vi.mocked(client.filteredStats).mockClear();
    store.selectCompare({ mode: "off" });
    await flush();
    expect(vi.mocked(client.filteredStats).mock.calls).toEqual([["landing", TODAY - 6, TODAY, [PATH]]]);
    expect(store.getState()).toMatchObject({ previous: null, compared: null });
    store.dispose();
  });

  it("loads the previous day for the hours kind from filtered_stats", async () => {
    const nowMs = TODAY * DAY_MS + 5 * 3600000;
    const { client, store } = await open(
      "?id=landing&range=today&f.path=/docs/",
      {
        filteredStats: vi.fn(async (site: string, from: number, to: number) =>
          makeFiltered(site, from, to, {
            firstDay: TODAY - 1,
            hours: [{ hour: from * 24 + 1, views: 3, sessions: 3, visitors: 3, bounces: 0 }],
          }),
        ),
      },
      nowMs,
    );
    expect(client.filteredStats).toHaveBeenCalledWith("landing", TODAY - 1, TODAY - 1, [PATH]);
    const s = store.getState();
    expect(s.previousRows).toMatchObject({ kind: "hours", day: TODAY - 1, fromHour: (TODAY - 1) * 24 });
    expect(s.previous?.total?.views).toBe(3);
    expect(s.current?.total?.views).toBe(3);
    store.dispose();
  });

  it("shows FILTER_RANGE_TOO_LARGE and retries", async () => {
    let fail = true;
    const { client, store } = await open("?id=landing&range=30d&f.path=/docs/", {
      filteredStats: vi.fn(async (site: string, from: number, to: number) => {
        if (fail) throw new Error("range too large for a filter");
        return makeFiltered(site, from, to);
      }),
    });
    expect(store.getState()).toMatchObject({
      status: "error",
      error: FILTER_RANGE_TOO_LARGE,
      stats: null,
      filterInfo: null,
    });
    fail = false;
    store.retry();
    await flush();
    expect(store.getState().status).toBe("ready");
    expect(client.filteredStats).toHaveBeenCalled();
    store.dispose();
  });

  it("does not wait for data when a filter matches nothing", async () => {
    const { store } = await open(
      "?id=landing&range=7d&f.path=/nothing",
      {
        filteredStats: vi.fn(async (site: string, from: number, to: number) => {
          const { eventDays: _e, rejected: _r, ...base } = makeStats(site, from, to, 0);
          return { ...base, firstDay: null, partial: false, hours: [] };
        }),
        listSites: vi.fn(async () => [{ id: "landing", origins: [], isPublic: false }]),
      },
      NOW_MS,
      true,
    );
    expect(store.getState().status).toBe("ready");
    store.dispose();
  });

  it("selectSite navigates without filters", async () => {
    const { store, navs } = await open("?id=landing&range=7d&f.path=/docs/");
    store.selectSite("blog");
    expect(navs.at(-1)).toContain("blog");
    expect(navs.at(-1)).not.toContain("f.");
    store.dispose();
  });

  it("carries durations into stats and previousRows for unfiltered and filtered day ranges", async () => {
    const curDurations = [{ day: TODAY, seconds: 600 }];
    const prevDurations = [{ day: TODAY - 7, seconds: 450 }];
    const unfiltered = await open("?id=landing&range=7d", {
      stats: vi.fn(async (site: string, from: number, to: number) =>
        makeStats(site, from, to, 10, {
          durations: to === TODAY ? curDurations : prevDurations,
        }),
      ),
    });
    expect(unfiltered.store.getState().stats?.durations).toEqual(curDurations);
    expect(unfiltered.store.getState().previousRows).toMatchObject({
      kind: "days",
      durations: prevDurations,
    });
    unfiltered.store.dispose();

    const filtered = await open("?id=landing&range=7d&f.path=/docs/", {
      filteredStats: vi.fn(async (site: string, from: number, to: number) =>
        makeFiltered(site, from, to, {
          firstDay: TODAY - 30,
          durations: to === TODAY ? curDurations : prevDurations,
        }),
      ),
    });
    expect(filtered.store.getState().stats?.durations).toEqual(curDurations);
    expect(filtered.store.getState().previousRows).toMatchObject({
      kind: "days",
      durations: prevDurations,
    });
    filtered.store.dispose();
  });
});

describe("site goals", () => {
  async function open(search: string, overrides: Partial<FullClient> = {}) {
    const client = makeClient({
      filteredStats: vi.fn(async (site: string, from: number, to: number) => {
        const { eventDays: _e, rejected: _r, ...base } = makeStats(site, from, to, 5);
        return { ...base, firstDay: from, partial: false, hours: [] as HourRow[] };
      }),
      ...overrides,
    });
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: true,
      search,
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await store.start();
    await flush();
    return { client, store };
  }

  it("loads conversions with range and filters, and reloads on filter and range changes", async () => {
    const conversions = vi.fn(async (_site: string, from: number) => ({
      firstDay: from + 2,
      partial: false,
      visitors: 20,
      goals: [{ name: "Signup", conversions: 5, visitors: 3, currency: null, revenue: null, revenueCount: null }],
    }));
    const { client, store } = await open("?id=landing&range=7d", { conversions });
    expect(client.conversions).toHaveBeenCalledWith("landing", TODAY - 6, TODAY, []);
    expect(store.getState().goals).toEqual({
      status: "ready",
      error: "",
      data: {
        firstDay: TODAY - 4,
        partial: false,
        visitors: 20,
        goals: [{ name: "Signup", conversions: 5, visitors: 3, currency: null, revenue: null, revenueCount: null }],
      },
      from: TODAY - 4,
    });

    store.setFilter({ dimension: "goal", keys: ["Signup"] });
    await flush();
    expect(client.conversions).toHaveBeenLastCalledWith("landing", TODAY - 6, TODAY, [
      { dimension: "goal", keys: ["Signup"] },
    ]);

    store.selectRange("30d");
    await flush();
    expect(client.conversions).toHaveBeenLastCalledWith("landing", TODAY - 29, TODAY, [
      { dimension: "goal", keys: ["Signup"] },
    ]);
    store.dispose();
  });

  it("sets goals.from to from when firstDay is null", async () => {
    const { store } = await open("?id=landing&range=7d", {
      conversions: vi.fn(async () => ({
        firstDay: null,
        partial: false,
        visitors: 0,
        goals: [],
      })),
    });
    expect(store.getState().goals.from).toBe(TODAY - 6);
    store.dispose();
  });

  it("does not call conversions in Realtime and sets goals to idle", async () => {
    const { client, store } = await open("?id=landing&range=realtime");
    expect(client.conversions).not.toHaveBeenCalled();
    expect(store.getState().goals).toEqual({ status: "idle", error: "", data: null, from: null });

    store.selectRange("7d");
    await flush();
    expect(client.conversions).toHaveBeenCalledTimes(1);

    store.selectRange("realtime");
    await flush();
    expect(client.conversions).toHaveBeenCalledTimes(1);
    expect(store.getState().goals).toEqual({ status: "idle", error: "", data: null, from: null });
    store.dispose();
  });

  it("keeps stats ready when conversions rejects, and maps range too large", async () => {
    const a = await open("?id=landing&range=7d", {
      conversions: vi.fn(async () => {
        throw new Error("boom");
      }),
    });
    expect(a.store.getState().status).toBe("ready");
    expect(a.store.getState().stats?.total.views).toBe(10);
    expect(a.store.getState().goals).toEqual({
      status: "error",
      error: "boom",
      data: null,
      from: null,
    });
    a.store.dispose();

    const b = await open("?id=landing&range=30d", {
      conversions: vi.fn(async () => {
        throw new Error("range too large for a filter");
      }),
    });
    expect(b.store.getState().status).toBe("ready");
    expect(b.store.getState().goals).toEqual({
      status: "error",
      error: FILTER_RANGE_TOO_LARGE,
      data: null,
      from: null,
    });
    b.store.dispose();
  });

  it("ignores stale conversions responses when seq changes", async () => {
    let resolveFirst!: (v: { firstDay: number | null; partial: boolean; visitors: number; goals: [] }) => void;
    const conversions = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce({
        firstDay: TODAY - 29,
        partial: false,
        visitors: 40,
        goals: [{ name: "Docs", conversions: 2, visitors: 2 }],
      });
    const { store } = await open("?id=landing&range=7d", { conversions });
    store.selectRange("30d");
    await flush();
    resolveFirst({ firstDay: TODAY - 6, partial: false, visitors: 10, goals: [] });
    await flush();
    expect(store.getState().goals.data?.visitors).toBe(40);
    store.dispose();
  });
});

describe("site funnels", () => {
  const FUNNELS = [
    { name: "Checkout", steps: [{ event: "a" }, { event: "b" }] },
    { name: "Docs", steps: [{ path: "/d" }, { path: "/e" }] },
  ];
  async function open(search: string, overrides: Partial<FullClient> = {}) {
    const client = makeClient({
      listFunnels: vi.fn(async () => FUNNELS),
      funnel: vi.fn(async (_s: string, _n: string, from: number) => ({
        firstDay: from + 1,
        partial: false,
        visitors: [10, 5],
      })),
      filteredStats: vi.fn(async (site: string, from: number, to: number) => {
        const { eventDays: _e, rejected: _r, ...base } = makeStats(site, from, to, 5);
        return { ...base, firstDay: from, partial: false, hours: [] as HourRow[] };
      }),
      ...overrides,
    });
    const urls: string[] = [];
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: true,
      search,
      setUrl: (u) => urls.push(u),
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await store.start();
    await flush();
    return { client, store, urls };
  }

  it("selects the funnel named by the address", async () => {
    const { store } = await open("?id=landing&range=7d&funnel=Docs");
    expect(store.getState().funnels.selected).toBe("Docs");
    store.dispose();
  });

  it("selects the first funnel for a missing or unknown name", async () => {
    for (const search of ["?id=landing&range=7d", "?id=landing&range=7d&funnel=Nope"]) {
      const { store } = await open(search);
      expect(store.getState().funnels.selected).toBe("Checkout");
      store.dispose();
    }
  });

  it("calls funnel with the range and filters of the page and clips from", async () => {
    const { client, store } = await open("?id=landing&range=7d&f.path=%2Fa");
    expect(client.funnel).toHaveBeenCalledWith("landing", "Checkout", TODAY - 6, TODAY, [
      { dimension: "path", keys: ["/a"] },
    ]);
    const f = store.getState().funnels;
    expect(f.status).toBe("ready");
    expect(f.from).toBe(TODAY - 5);
    store.dispose();
  });

  it("selectFunnel writes the address after the filters and loads only the funnel", async () => {
    const { client, store, urls } = await open("?id=landing&range=7d&f.path=%2Fa");
    expect(urls).toEqual([]);
    const stats = vi.mocked(client.filteredStats).mock.calls.length;
    const conv = vi.mocked(client.conversions).mock.calls.length;
    store.selectFunnel("Docs");
    store.selectFunnel("Docs");
    store.selectFunnel("Unknown");
    await flush();
    expect(urls).toHaveLength(1);
    expect(urls[0]).toMatch(/f\.path=%2Fa&funnel=Docs$/);
    expect(client.funnel).toHaveBeenCalledTimes(2);
    expect(client.funnel).toHaveBeenLastCalledWith("landing", "Docs", TODAY - 6, TODAY, expect.any(Array));
    expect(vi.mocked(client.filteredStats).mock.calls.length).toBe(stats);
    expect(vi.mocked(client.conversions).mock.calls.length).toBe(conv);
    store.dispose();
  });

  it("does not add the funnel parameter on a plain load", async () => {
    const { store, urls } = await open("?id=landing&range=7d");
    store.selectRange("30d");
    await flush();
    expect(urls.at(-1)).not.toContain("funnel=");
    store.dispose();
  });

  it("makes no funnel call in Realtime", async () => {
    const { client, store } = await open("?id=landing&range=realtime");
    expect(client.funnel).not.toHaveBeenCalled();
    expect(store.getState().funnels.status).toBe("idle");
    store.dispose();
  });

  it("keeps a list error out of the page", async () => {
    const { store } = await open("?id=landing&range=7d", {
      listFunnels: vi.fn(async () => {
        throw new Error("boom");
      }),
    });
    expect(store.getState().status).toBe("ready");
    expect(store.getState().funnels.listError).toBe("boom");
    store.dispose();
  });

  it("maps range too large", async () => {
    const { store } = await open("?id=landing&range=7d", {
      funnel: vi.fn(async () => {
        throw new Error("range too large for a filter");
      }),
    });
    expect(store.getState().funnels).toMatchObject({ status: "error", error: FILTER_RANGE_TOO_LARGE });
    store.dispose();
  });

  it("drops a stale answer after a new load", async () => {
    let first!: (v: { firstDay: number | null; partial: boolean; visitors: number[] }) => void;
    const funnel = vi
      .fn()
      .mockImplementationOnce(() => new Promise((resolve) => (first = resolve)))
      .mockResolvedValueOnce({ firstDay: null, partial: false, visitors: [40, 20] });
    const { store } = await open("?id=landing&range=7d", { funnel });
    store.selectRange("30d");
    await flush();
    first({ firstDay: null, partial: false, visitors: [1, 1] });
    await flush();
    expect(store.getState().funnels.data?.visitors).toEqual([40, 20]);
    store.dispose();
  });
});

describe("site event props", () => {
  async function open(search: string, overrides: Partial<FullClient> = {}) {
    const client = makeClient({
      filteredStats: vi.fn(async (site: string, from: number, to: number) => {
        const { eventDays: _e, rejected: _r, ...base } = makeStats(site, from, to, 5);
        return {
          ...base,
          firstDay: from,
          partial: false,
          hours: [] as HourRow[],
        };
      }),
      ...overrides,
    });
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: true,
      search,
      now: () => NOW_MS,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    await store.start();
    await flush();
    return { client, store };
  }
  const data = {
    firstDay: TODAY - 3,
    partial: false,
    props: [{ name: "plan", values: [] }],
  };

  it("loads with the name before the first colon, range and filters, and reloads on a filter change", async () => {
    const eventProps = vi.fn(async () => data);
    const { client, store } = await open("?id=landing&range=7d", {
      eventProps,
    });
    store.selectEvent("wallet_connect:plug");
    expect(store.getState().eventProps.status).toBe("loading");
    await flush();
    const { from, to } = store.getState();
    expect(client.eventProps).toHaveBeenCalledWith("landing", from, to, "wallet_connect", []);
    expect(store.getState().eventProps).toEqual({
      event: "wallet_connect:plug",
      status: "ready",
      error: "",
      data,
      from: TODAY - 3,
    });
    store.setFilter({ dimension: "browser", keys: ["Firefox"] });
    await flush();
    expect(eventProps).toHaveBeenCalledTimes(2);
    expect(eventProps).toHaveBeenLastCalledWith("landing", from, to, "wallet_connect", [
      { dimension: "browser", keys: ["Firefox"] },
    ]);
    store.dispose();
  });

  it("shows FILTER_RANGE_TOO_LARGE", async () => {
    const eventProps = vi.fn(async () => {
      throw new Error("range too large for a filter");
    });
    const { store } = await open("?id=landing&range=7d", { eventProps });
    store.selectEvent("signup");
    await flush();
    expect(store.getState().eventProps).toMatchObject({
      event: "signup",
      status: "error",
      error: FILTER_RANGE_TOO_LARGE,
      data: null,
    });
    store.dispose();
  });

  it("ignores a stale answer after the selection changes", async () => {
    let resolveFirst!: (v: typeof data) => void;
    const second = { ...data, firstDay: TODAY - 1 };
    const eventProps = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockResolvedValueOnce(second);
    const { store } = await open("?id=landing&range=7d", { eventProps });
    store.selectEvent("a");
    store.selectEvent("b");
    await flush();
    resolveFirst(data);
    await flush();
    expect(store.getState().eventProps.event).toBe("b");
    expect(store.getState().eventProps.data).toEqual(second);
    store.dispose();
  });

  it("makes no call in Realtime, keeps the selection and clears on null", async () => {
    const { client, store } = await open("?id=landing&range=realtime");
    store.selectEvent("signup");
    await flush();
    expect(client.eventProps).not.toHaveBeenCalled();
    expect(store.getState().eventProps).toEqual({
      event: "signup",
      status: "idle",
      error: "",
      data: null,
      from: null,
    });

    store.selectRange("7d");
    await flush();
    expect(client.eventProps).toHaveBeenCalledTimes(1);
    store.selectRange("realtime");
    await flush();
    expect(client.eventProps).toHaveBeenCalledTimes(1);
    expect(store.getState().eventProps).toEqual({
      event: "signup",
      status: "idle",
      error: "",
      data: null,
      from: null,
    });

    store.selectEvent(null);
    expect(store.getState().eventProps).toEqual({
      event: null,
      status: "idle",
      error: "",
      data: null,
      from: null,
    });
    store.dispose();
  });
});

describe("site time zone", () => {
  const AUCKLAND: SiteTimeZone = {
    zone: "Pacific/Auckland",
    offsets: [
      { from: 1790431200, minutes: 780 },
      { from: 1806760800, minutes: 720 },
    ],
    setAt: 1796000000000,
    since: dayOfIso("2026-12-01") as number,
  };
  const LA_2026: SiteTimeZone = {
    zone: "America/Los_Angeles",
    offsets: zoneOffsets("America/Los_Angeles", Date.UTC(2026, 0, 1)),
    setAt: 1796000000000,
    since: null,
  };

  it("loads siteTimeZone first, then queries stats and hourly using the site's local day", async () => {
    const nowMs = Date.UTC(2026, 11, 6, 15, 0, 40); // 2026-12-07 04:00:40 NZDT -> day 20794
    const dec7 = 20794;
    const dec7Hours = dayHours(AUCKLAND.offsets, dec7);
    const dec6Hours = dayHours(AUCKLAND.offsets, dec7 - 1);
    const client = makeClient({
      siteTimeZone: vi.fn(async () => AUCKLAND),
      hourly: vi.fn(
        async (_site: string, fromHour: number, toHour: number): Promise<HourRow[]> => [
          { hour: fromHour, views: 5, sessions: 3, visitors: 2, bounces: 0 },
          { hour: toHour, views: 1, sessions: 1, visitors: 1, bounces: 0 },
        ],
      ),
    });
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: false,
      search: "?id=landing&range=today",
      now: () => nowMs,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    await store.start();
    await flush();

    expect(client.siteTimeZone).toHaveBeenCalledWith("landing");
    expect(client.stats).toHaveBeenCalledWith("landing", dec7, dec7);
    expect(client.hourly).toHaveBeenCalledWith("landing", dec7Hours.fromHour, dec7Hours.toHour);
    expect(client.hourly).toHaveBeenCalledWith("landing", dec6Hours.fromHour, dec6Hours.toHour);
    const s = store.getState();
    expect(s.siteZone).toEqual(AUCKLAND);
    expect(s.from).toBe(dec7);
    expect(s.to).toBe(dec7);
    expect(s.previousRows).toMatchObject({ kind: "hours", day: dec7 - 1, fromHour: dec6Hours.fromHour });
    store.dispose();
  });

  it("queries all 25 UTC hours for a 25-hour Yesterday", async () => {
    const nov2 = dayOfIso("2026-11-02") as number;
    const nov1 = nov2 - 1;
    const nov1Hours = dayHours(LA_2026.offsets, nov1);
    expect(nov1Hours.toHour - nov1Hours.fromHour + 1).toBe(25);
    const client = makeClient({
      siteTimeZone: vi.fn(async () => LA_2026),
    });
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: false,
      search: "?id=landing&range=yesterday",
      now: () => Date.UTC(2026, 10, 2, 18, 0, 0), // 10:00 PST on Nov 2
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    await store.start();
    await flush();

    expect(client.stats).toHaveBeenCalledWith("landing", nov1, nov1);
    expect(client.hourly).toHaveBeenCalledWith("landing", nov1Hours.fromHour, nov1Hours.toHour);
    store.dispose();
  });

  it("converts filtered hours for both the shown day and the previous day", async () => {
    const nowMs = Date.UTC(2026, 11, 6, 15, 0, 40); // 04:00:40 NZDT on Dec 7 (day 20794)
    const dec7 = 20794;
    const dec6 = dec7 - 1;
    const dec7Hours = dayHours(AUCKLAND.offsets, dec7);
    const dec6Hours = dayHours(AUCKLAND.offsets, dec6);
    const client = makeClient({
      siteTimeZone: vi.fn(async () => AUCKLAND),
      filteredStats: vi.fn(async (site: string, from: number, to: number) => {
        const { eventDays: _e, rejected: _r, engagement: _g, ...base } = makeStats(site, from, to, 4);
        return {
          ...base,
          firstDay: dec6,
          partial: false,
          hours: [
            { hour: from * 24 + 1, views: 6, sessions: 4, visitors: 3, bounces: 0 },
            { hour: (from - 1) * 24 + 23, views: 99, sessions: 99, visitors: 99, bounces: 0 },
          ],
        };
      }),
    });
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: false,
      search: "?id=landing&range=today&f.path=/docs/",
      now: () => nowMs,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    await store.start();
    await flush();

    expect(client.filteredStats).toHaveBeenCalledWith("landing", dec7, dec7, [{ dimension: "path", keys: ["/docs/"] }]);
    expect(client.filteredStats).toHaveBeenCalledWith("landing", dec6, dec6, [{ dimension: "path", keys: ["/docs/"] }]);
    const s = store.getState();
    expect(s.hours).toEqual([{ hour: dec7Hours.fromHour + 1, views: 6, sessions: 4, visitors: 3, bounces: 0 }]);
    expect(s.previousRows).toEqual({
      kind: "hours",
      day: dec6,
      fromHour: dec6Hours.fromHour,
      hours: [{ hour: dec6Hours.fromHour + 1, views: 6, sessions: 4, visitors: 3, bounces: 0 }],
    });
    expect(s.current?.total?.views).toBe(6);
    expect(s.previous?.total?.views).toBe(6);
    store.dispose();
  });

  it("selectCustomRange accepts the site's today even when ahead of UTC today", async () => {
    const nowMs = Date.UTC(2026, 11, 6, 15, 0, 40); // UTC day is 20793, Auckland today is 20794
    const dec7 = 20794;
    const client = makeClient({ siteTimeZone: vi.fn(async () => AUCKLAND) });
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: false,
      search: "?id=landing&range=7d",
      now: () => nowMs,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    await store.start();
    await flush();

    store.selectCustomRange(dec7 - 2, dec7);
    await flush();

    expect(store.getState().range).toBe("custom");
    expect(store.getState().from).toBe(dec7 - 2);
    expect(store.getState().to).toBe(dec7);
    expect(client.stats).toHaveBeenCalledWith("landing", dec7 - 2, dec7);

    // Day after site's today is still rejected
    store.selectCustomRange(dec7, dec7 + 1);
    await flush();
    expect(store.getState().to).toBe(dec7);
    store.dispose();
  });

  it("falls back to UTC when siteTimeZone rejects", async () => {
    const nowMs = Date.UTC(2026, 11, 6, 15, 0, 40); // UTC day is 20793
    const dec6 = 20793;
    const client = makeClient({
      siteTimeZone: vi.fn(async () => {
        throw new Error("time zone unavailable");
      }),
    });
    const timers = makeFakeTimers();
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: false,
      search: "?id=landing&range=today",
      now: () => nowMs,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });

    await store.start();
    await flush();

    const s = store.getState();
    expect(s.status).toBe("ready");
    expect(s.siteZone).toEqual(UTC_SITE_ZONE);
    expect(s.from).toBe(dec6);
    expect(s.to).toBe(dec6);
    expect(client.stats).toHaveBeenCalledWith("landing", dec6, dec6);
    expect(client.hourly).toHaveBeenCalledWith("landing", dec6 * 24, dec6 * 24 + 23);
    store.dispose();
  });
});

describe("recut", () => {
  const PATH = { dimension: "path", keys: ["/docs/"] } as const;
  const SINCE = TODAY - 3;
  const zoneWith = (since: number | null, minutes = 60): SiteTimeZone => ({
    zone: "Europe/Paris",
    offsets: [{ from: 0, minutes }],
    setAt: null,
    since,
  });

  function filtered(site: string, from: number, to: number, firstDay: number | null) {
    const { eventDays: _e, rejected: _r, ...base } = makeStats(site, from, to, 5);
    return { ...base, firstDay, partial: false, hours: [] as HourRow[] };
  }

  async function open(
    search: string,
    {
      zone = zoneWith(SINCE),
      firstDay = TODAY - 89,
      recutFails = false,
    }: { zone?: SiteTimeZone; firstDay?: number | null; recutFails?: boolean } = {},
  ) {
    const client = makeClient({
      siteTimeZone: vi.fn(async () => zone),
      filteredStats: vi.fn(async (site: string, from: number, to: number, _f: unknown, recut?: boolean) => {
        if (recut && recutFails) throw new Error("range too large for a filter");
        return filtered(site, from, to, firstDay);
      }),
    });
    const store = createSiteStore({
      client,
      site: "landing",
      canister: null,
      signedIn: false,
      search,
      now: () => NOW_MS,
      setTimer: () => 0,
      clearTimer: () => {},
    });
    await store.start();
    await flush();
    return { client, store };
  }

  it("uses recut without a filter for a range before since", async () => {
    const { client, store } = await open("?id=landing&range=7d");
    expect(client.filteredStats).toHaveBeenCalledWith("landing", TODAY - 6, TODAY, [], true);
    // The UTC guess of the start asks for the aggregates one time. The zone is not UTC, so that answer is dropped.
    expect(
      vi.mocked(client.stats).mock.calls.filter(([, from, to]) => from === TODAY - 6 && to === TODAY),
    ).toHaveLength(1);
    const s = store.getState();
    expect(s.recut).toBe(true);
    expect(s.filterInfo).toBeNull();
    expect(s.stats?.total.views).toBe(5);
    store.dispose();
  });

  it("uses recut with a filter", async () => {
    const { client, store } = await open("?id=landing&range=7d&f.path=/docs/");
    expect(client.filteredStats).toHaveBeenCalledWith("landing", TODAY - 6, TODAY, [PATH], true);
    // The UTC guess of the start asks without recut one time. The zone is not UTC, so that answer is dropped.
    expect(
      vi.mocked(client.filteredStats).mock.calls.filter((call) => call[0] === "landing" && call.length === 4),
    ).toHaveLength(1);
    expect(store.getState().recut).toBe(true);
    expect(store.getState().filterInfo).not.toBeNull();
    store.dispose();
  });

  it("falls back to stats when the range starts before firstDay", async () => {
    const { client, store } = await open("?id=landing&range=7d", { firstDay: TODAY - 2 });
    expect(client.stats).toHaveBeenCalledWith("landing", TODAY - 6, TODAY);
    expect(store.getState().recut).toBe(false);
    store.dispose();
  });

  it("falls back to a plain filtered read when firstDay > from with a filter", async () => {
    const { client, store } = await open("?id=landing&range=7d&f.path=/docs/", { firstDay: TODAY - 2 });
    expect(client.filteredStats).toHaveBeenCalledWith("landing", TODAY - 6, TODAY, [PATH]);
    expect(store.getState().recut).toBe(false);
    store.dispose();
  });

  it("falls back to stats when the recut call throws", async () => {
    const { client, store } = await open("?id=landing&range=7d", { recutFails: true });
    expect(client.stats).toHaveBeenCalledWith("landing", TODAY - 6, TODAY);
    expect(store.getState().status).toBe("ready");
    expect(store.getState().recut).toBe(false);
    store.dispose();
  });

  it("shows the error when the recut call throws with a filter", async () => {
    const { store } = await open("?id=landing&range=7d&f.path=/docs/", { recutFails: true });
    expect(store.getState().status).toBe("error");
    expect(store.getState().error).toBe(FILTER_RANGE_TOO_LARGE);
    store.dispose();
  });

  it.each([
    ["from >= since", "?id=landing&range=today", zoneWith(SINCE)],
    ["zero offsets", "?id=landing&range=7d", zoneWith(SINCE, 0)],
    ["no since", "?id=landing&range=7d", zoneWith(null)],
    ["from < today - 89", "?id=landing&range=12m", zoneWith(SINCE)],
  ])("does not recut when %s", async (_name, search, zone) => {
    const { client, store } = await open(search, { zone });
    expect(vi.mocked(client.filteredStats).mock.calls.some((c) => c[4] === true)).toBe(false);
    expect(client.stats).toHaveBeenCalled();
    expect(store.getState().recut).toBe(false);
    store.dispose();
  });

  it("chooses on its own for the previous period", async () => {
    const { client, store } = await open("?id=landing&range=7d");
    expect(client.filteredStats).toHaveBeenCalledWith("landing", TODAY - 13, TODAY - 7, [], true);
    expect(store.getState().previous).not.toBeNull();
    store.dispose();
  });
});
