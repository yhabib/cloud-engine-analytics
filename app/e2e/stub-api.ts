// A stand-in for shared/api.ts in the e2e build: the same createClient and createAuth,
// answering from fixtures/canister.json. Days, hours and minutes are relative to now.
import fixture from "./fixtures/canister.json";
import type { Funnel, Goal } from "../../shared/api-types.ts";

type Row = { key: string; views: number; sessions: number; visitors: number };
type Count = {
  views: number;
  sessions: number;
  visitors: number;
  bounces: number;
};
type Data = typeof fixture;

const DAY_MS = 86400000;
const nowMs = () => Date.now();
const today = () => Math.floor(nowMs() / DAY_MS);
const thisHour = () => Math.floor(nowMs() / 3600000);
const thisMinute = () => Math.floor(nowMs() / 60000);

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
const data: Data = clone(fixture);
const overview: Record<string, Data["overview"]["landing"]> = data.overview;
if (localStorage.getItem("e2e-ledger-sites") === "1") {
  for (const id of ["retired", "beta"]) {
    data.sites.push({ id, origins: [`https://${id}.example`], isPublic: false, pathPatterns: [] });
  }
  overview.retired = [{ hoursAgo: 25, visitors: 10, sessions: 10, views: 25, bounces: 0 }];
  overview.beta = [];
}
// "e2e-quiet-sites": four public sites with no visit in the last 24 hours. "busy" had many page views in the 24 hours
// before, "small" had a few, "older" had its last one 3 days ago, and "unseen" has none.
if (localStorage.getItem("e2e-quiet-sites") === "1") {
  const views = (hoursAgo: number, n: number) => [{ hoursAgo, visitors: n, sessions: n, views: n, bounces: 0 }];
  const quiet = { busy: views(30, 25), small: views(30, 7), older: views(72, 30), unseen: [] };
  for (const [id, rows] of Object.entries(quiet)) {
    data.sites.push({ id, origins: [`https://${id}.example`], isPublic: true, pathPatterns: [] });
    overview[id] = rows;
  }
}
// "e2e-many-sites": 11 sites more, so the dashboard has more sites than the Access panel loads viewers for.
if (localStorage.getItem("e2e-many-sites") === "1") {
  for (let i = 1; i <= 11; i++) {
    data.sites.push({ id: `site-${i}`, origins: [`https://site-${i}.example`], isPublic: false, pathPatterns: [] });
    overview[`site-${i}`] = [];
  }
}
// "e2e-no-sites": a new install with no site. A site that a page adds lives in localStorage "e2e-added-sites", so the
// next page knows it.
const noSites = localStorage.getItem("e2e-no-sites") === "1";
if (noSites) {
  data.sites = JSON.parse(localStorage.getItem("e2e-added-sites") ?? "[]");
  for (const id of Object.keys(overview)) delete overview[id];
  for (const s of data.sites) overview[s.id] = [];
}
const sum = (rows: Count[]): Count => ({
  views: rows.reduce((a, r) => a + r.views, 0),
  sessions: rows.reduce((a, r) => a + r.sessions, 0),
  visitors: rows.reduce((a, r) => a + r.visitors, 0),
  bounces: rows.reduce((a, r) => a + r.bounces, 0),
});
const unknownSite = (site: string) => new Error(`unknown site: ${site}`);
type StoredZone = {
  zone: string;
  offsets: { from: number; minutes: number }[];
  setAt: number | null;
  since?: number | null;
};
// A test seeds entries with localStorage "e2e-time-zones" (JSON { [site]: { zone, offsets, setAt, since } }) and reads the
// setSiteTimeZone calls from window.__e2eTimeZoneCalls.
const timeZones: Record<string, StoredZone> = JSON.parse(localStorage.getItem("e2e-time-zones") ?? "{}");
const timeZoneCalls: {
  site: string;
  zone: string;
  offsets: { from: number; minutes: number }[];
}[] = [];
(window as unknown as { __e2eTimeZoneCalls: typeof timeZoneCalls }).__e2eTimeZoneCalls = timeZoneCalls;
const readGoals = (): Record<string, Goal[]> => JSON.parse(localStorage.getItem("e2e-goals") ?? "{}");
const readFunnels = (): Record<string, Funnel[]> => JSON.parse(localStorage.getItem("e2e-funnels") ?? "{}");
const writeFunnels = (map: Record<string, Funnel[]>) => localStorage.setItem("e2e-funnels", JSON.stringify(map));
const writeGoals = (map: Record<string, Goal[]>) => localStorage.setItem("e2e-goals", JSON.stringify(map));
const known = (site: string) => data.sites.some((s) => s.id === site);
// Shared with createAuth: a signed-out visitor is refused the data of a private site.
let signedIn = true;
// The viewer mode: a signed-in user who owns nothing and may read the listed sites and the public ones.
const viewerSites = (): string[] | null => {
  const raw = noOwner() ? "" : localStorage.getItem("e2e-viewer");
  return raw === null || !signedIn
    ? null
    : raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
};
// In the viewer mode the owner-only methods answer like the canister: an err, which the client turns into a rejection.
const ownerOnly = (): Promise<never> | null =>
  viewerSites() !== null ? Promise.reject(new Error("not an owner")) : null;
// "e2e-no-owner": the canister has no owner yet, so the signed-in user owns nothing. SETUP_CODE is its setup code.
const noOwner = () => localStorage.getItem("e2e-no-owner") === "1";
const SETUP_CODE = "00010aff102030405060708090a0b0c0";
// The invites live in localStorage "e2e-invites", so a link that one page makes works on the next page.
type StubInvite = {
  id: number;
  secret: string;
  role: "owner" | { viewer: string };
  createdAt: number;
  expiresAt: number;
};
const readInvites = (): StubInvite[] =>
  (JSON.parse(localStorage.getItem("e2e-invites") ?? "[]") as StubInvite[]).filter((i) => i.expiresAt > nowMs());
const writeInvites = (list: StubInvite[]) => localStorage.setItem("e2e-invites", JSON.stringify(list));
// "e2e-lose-reply": the next claim or accept works, but its reply does not arrive.
const loseReply = () => {
  if (localStorage.getItem("e2e-lose-reply") !== "1") return;
  localStorage.removeItem("e2e-lose-reply");
  throw new Error("The request timed out.");
};
const noPublicSites = () => localStorage.getItem("e2e-no-public-sites") === "1";
const lowMemory = () => localStorage.getItem("e2e-low-memory") === "1";
const zeroCycles = () => localStorage.getItem("e2e-zero-cycles") === "1";
const emptyStats = () => localStorage.getItem("e2e-empty-stats") === "1";
const noData = () => localStorage.getItem("e2e-no-data") === "1";
// "e2e-referrers" replaces the referrer rows: a JSON object of host to visitors.
const e2eReferrers = (): Row[] | null => {
  const raw = localStorage.getItem("e2e-referrers");
  if (!raw) return null;
  return Object.entries(JSON.parse(raw) as Record<string, number>).map(([key, visitors]) => ({
    key,
    views: visitors * 2,
    sessions: visitors,
    visitors,
  }));
};
const readable = (site: string, viewer: string[] | null) =>
  data.sites.some((s) => s.id === site && ((s.isPublic && !noPublicSites()) || viewer?.includes(site)));
const guard = (site: string) => {
  if (!known(site)) throw unknownSite(site);
  if (!signedIn && !data.sites.some((s) => s.id === site && s.isPublic)) throw new Error("not authorized");
  const viewer = viewerSites();
  if (viewer && !readable(site, viewer) && !data.sites.some((s) => s.id === site && s.isPublic))
    throw new Error("not authorized");
};

// A test seeds the IP countries of the landing site with localStorage "e2e-countries" (JSON array of rows).
const e2eCountries = (site: string): Row[] | null => {
  const raw = localStorage.getItem("e2e-countries");
  return site === "landing" && raw ? (JSON.parse(raw) as Row[]) : null;
};

const OLDER_WEIGHTS = [0.5, 1.6, 1, 0.75];

// A test sets localStorage "e2e-first-day" (days ago) for a site that started then.
const firstDaysAgo = () => Number(localStorage.getItem("e2e-first-day") ?? Number.POSITIVE_INFINITY);

function stats(site: string, from: number, to: number) {
  guard(site);
  // A site without its own fixture rows gets the rows of "landing", scaled down.
  const src = (data.stats as Record<string, (typeof data.stats)["landing"]>)[site] ?? data.stats.landing;
  const scale = site in data.stats ? 1 : 0.3;
  // "unseen" of "e2e-quiet-sites" never had a page view.
  const never = noData() || site === "unseen";
  const days = src.days
    .filter(({ daysAgo }) => daysAgo <= firstDaysAgo())
    .map(({ daysAgo, ...c }) => ({ day: today() - daysAgo, ...c }))
    .filter((d) => d.day >= from && d.day <= to);
  const rawDurations = site in data.stats ? (src.durations ?? []) : [];
  const durations = rawDurations
    .map(({ daysAgo, ...d }) => ({ day: today() - daysAgo, ...d }))
    .filter((d) => d.day >= from && d.day <= to);
  // A period that ended 30 days ago or more has other weights for its rows, so a comparison has rows that moved.
  const older = to <= today() - 30;
  const weight = (n: number, first: number) =>
    older ? (n === 0 ? first : OLDER_WEIGHTS[n % OLDER_WEIGHTS.length]) : 1;
  const rows = (rs: Row[], first = OLDER_WEIGHTS[0]) =>
    emptyStats()
      ? []
      : rs.map((r, n) => ({
          ...r,
          views: Math.round(r.views * scale),
          visitors: Math.round(r.visitors * weight(n, first)),
        }));
  // "e2e-more-pages" adds this number of pages, for a list that is longer than its panel.
  const more = Array.from({ length: Number(localStorage.getItem("e2e-more-pages") ?? 0) }, (_, n) => `/more-${n + 1}`);
  return {
    site,
    from,
    to,
    // "e2e-no-data": a site that has never had a page view.
    total: sum(never ? [] : days),
    days: never ? [] : days,
    paths: rows([...src.paths, ...more.map((key) => ({ key, views: 3, sessions: 2, visitors: 2 }))]),
    // The first referrer is new: it has no visitors in an older period.
    referrers: rows(e2eReferrers() ?? src.referrers, 0),
    utmSources: rows(src.utmSources),
    utmMediums: rows(src.utmMediums),
    utmCampaigns: rows(src.utmCampaigns),
    refs: rows(src.refs),
    devices: rows(src.devices),
    browsers: rows(src.browsers),
    oses: rows(src.oses),
    languages: rows(src.languages),
    timeZones: rows(src.timeZones),
    countries: rows(e2eCountries(site) ?? (src as { countries?: Row[] }).countries ?? []),
    events: emptyStats() || noData() ? [] : src.events,
    eventDays: src.eventDays
      .map(({ daysAgo, ...e }) => ({ day: today() - daysAgo, ...e }))
      .filter((e) => e.day >= from && e.day <= to),
    durations,
    rejected: src.rejected,
    engagement: [
      ...(site in data.stats ? src.engagement : []),
      ...more.map((key) => ({ key, seconds: 20, depth: 50, count: 1 })),
    ],
    pages: [...src.pages, ...more.map((key) => ({ key, views: 3, sessions: 2, exits: 1, bounces: 1 }))],
    exitPages: src.exitPages,
  };
}

const LISTS: Record<string, string> = {
  path: "paths",
  referrer: "referrers",
  utmSource: "utmSources",
  utmMedium: "utmMediums",
  utmCampaign: "utmCampaigns",
  ref: "refs",
  device: "devices",
  browser: "browsers",
  os: "oses",
  language: "languages",
  timeZone: "timeZones",
  country: "countries",
  event: "events",
};

const halve = <T extends Count>(c: T): T => ({
  ...c,
  views: Math.floor(c.views / 2),
  sessions: Math.floor(c.sessions / 2),
  visitors: Math.floor(c.visitors / 2),
  bounces: Math.floor(c.bounces / 2),
});

type StubFilter = { dimension: string; keys: string[]; op?: "is" | "isNot" | "contains" };

function matchesFilter(f: StubFilter, key: string): boolean {
  if (f.op === "isNot") return !f.keys.includes(key);
  if (f.op === "contains") {
    const low = key.toLowerCase();
    return f.keys.some((k) => low.includes(k.toLowerCase()));
  }
  return f.keys.includes(key);
}

function filteredStats(site: string, from: number, to: number, filters: StubFilter[], recut?: boolean) {
  const out = plainFilteredStats(site, from, to, filters);
  if (recut !== true) return out;
  const src = (data.stats as Record<string, (typeof data.stats)["landing"]>)[site] ?? data.stats.landing;
  const oldest = src.days.length === 0 ? null : today() - Math.max(...src.days.map((d) => d.daysAgo));
  return { ...out, firstDay: oldest === null ? null : Math.max(oldest, today() - 89) };
}

function plainFilteredStats(site: string, from: number, to: number, filters: StubFilter[]) {
  const { eventDays: _eventDays, rejected: _rejected, engagement: _engagement, ...rest } = stats(site, from, to);
  const src = (data.stats as Record<string, (typeof data.stats)["landing"]>)[site] ?? data.stats.landing;
  const oldest = src.days.length === 0 ? null : today() - Math.max(...src.days.map((d) => d.daysAgo));
  if (filters.length === 0) return { ...rest, hours: [], partial: false, firstDay: oldest };
  const out: Record<string, unknown> = {
    ...rest,
    total: halve(rest.total),
    days: rest.days.map(halve),
    durations: rest.durations.map((d) => ({
      ...d,
      seconds: Math.floor(d.seconds / 2),
    })),
    partial: false,
    firstDay: src.days.length === 0 ? null : today() - 89,
  };
  for (const f of filters) {
    if (f.dimension === "entryPage") {
      out.pages = (out.pages as { key: string }[]).filter((r) => matchesFilter(f, r.key));
      out.paths = (out.paths as { key: string }[]).filter((r) => matchesFilter(f, r.key));
      continue;
    }
    const list = LISTS[f.dimension];
    if (list)
      out[list] = (out[list] as { key?: string; name?: string }[]).filter((r) =>
        matchesFilter(f, r.key ?? r.name ?? ""),
      );
  }
  if (to - from <= 1) {
    const rows = (data.hourly as Record<string, typeof data.hourly.landing>)[site] ?? data.hourly.landing;
    out.hours = hourRows(rows, from * 24, to * 24 + 23).map(halve);
  } else {
    out.hours = [];
  }
  return out as typeof rest & {
    hours: ReturnType<typeof hourRows>;
    partial: boolean;
    firstDay: number | null;
  };
}

const hourRows = (rows: ({ hoursAgo: number } & Count)[], from: number, to: number) =>
  rows
    .map(({ hoursAgo, ...c }) => ({ hour: thisHour() - hoursAgo, ...c }))
    .filter((h) => h.hour >= Math.max(from, (today() - firstDaysAgo()) * 24) && h.hour <= to);

// The ranges of the `overview` calls of this page.
const overviewCalls: { from: number; to: number }[] = [];
(window as unknown as { __e2eOverviewCalls: typeof overviewCalls }).__e2eOverviewCalls = overviewCalls;

const later = <T>(v: T): Promise<T> => Promise.resolve(clone(v));

// A test sets localStorage "e2e-slow" (ms) for slow answers. Each method gets its own delay
// (1 to 1.75 times the value), so the answers do not arrive together.
const slowMs = () => Number(localStorage.getItem("e2e-slow") ?? 0);
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
function slowed<T extends object>(client: T): T {
  const out: Record<string, unknown> = {};
  Object.entries(client).forEach(([name, fn], i) => {
    out[name] = (...args: unknown[]) => {
      const call = () => (fn as (...a: unknown[]) => unknown)(...args);
      const ms = slowMs();
      return ms > 0 ? wait(ms * (1 + (i % 4) / 4)).then(call) : call();
    };
  });
  return out as T;
}

export function createClient(
  _options: { canisterId?: string; identity?: unknown; host?: string; actor?: unknown } = {},
) {
  return slowed({
    version: () => later("0.1.0"),
    resources: () => {
      const base = zeroCycles() ? { ...data.resources, cycles: 0 } : data.resources;
      // 90 % of the 3 GiB limit
      return ownerOnly() ?? later(lowMemory() ? { ...base, memoryBytes: 2899102925 } : base);
    },
    stats: async (site: string, from: number, to: number) => {
      if (localStorage.getItem("e2e-hold-stats") === "1") return new Promise<never>(() => {});
      if (localStorage.getItem("e2e-fail-stats") === "1") throw new Error("stats unavailable");
      return clone(stats(site, from, to));
    },
    filteredStats: async (site: string, from: number, to: number, filters: StubFilter[], recut?: boolean) => {
      if (localStorage.getItem("e2e-hold-stats") === "1") return new Promise<never>(() => {});
      return clone(filteredStats(site, from, to, filters, recut));
    },
    conversions: async (site: string, from: number, to: number, filters: StubFilter[]) => {
      guard(site);
      const fs = filteredStats(site, from, to, filters);
      return clone({
        firstDay: fs.firstDay,
        partial: fs.partial,
        visitors: fs.total.visitors,
        goals: (readGoals()[site] ?? []).map((g, i) => ({
          name: g.name,
          conversions: 5 - i,
          visitors: 3 - Math.min(i, 2),
          currency: g.currency ?? null,
          revenue: g.currency ? 59970 : null,
          revenueCount: g.currency ? 3 : null,
        })),
      });
    },
    funnel: async (site: string, name: string, from: number, to: number, filters: StubFilter[]) => {
      guard(site);
      const fail = localStorage.getItem("e2e-fail-funnel");
      if (fail) throw new Error(fail);
      const f = (readFunnels()[site] ?? []).find((x) => x.name === name);
      if (!f) throw new Error("unknown funnel");
      const fs = filteredStats(site, from, to, filters);
      return clone({
        firstDay: fs.firstDay,
        partial: false,
        visitors: f.steps.map((_, i) => Math.max(10 - 3 * i, 0)),
      });
    },
    eventProps: async (site: string, from: number, to: number, event: string, filters: StubFilter[]) => {
      guard(site);
      const fs = filteredStats(site, from, to, filters);
      return clone({
        firstDay: fs.firstDay,
        partial: fs.partial,
        props:
          event !== "signup"
            ? []
            : [
                {
                  name: "plan",
                  values: [
                    { value: "pro", count: 4, visitors: 3 },
                    { value: "free", count: 2, visitors: 2 },
                  ],
                },
              ],
      });
    },
    hourly: (site: string, from: number, to: number) => {
      try {
        guard(site);
      } catch (e) {
        return Promise.reject(e);
      }
      const rows = (data.hourly as Record<string, typeof data.hourly.landing>)[site] ?? data.hourly.landing;
      // The fixture holds 48 hours. A longer span (the heat map) gets a fixed pattern for the older hours.
      const older =
        to - from <= 48 || localStorage.getItem("e2e-empty-stats") === "1"
          ? []
          : Array.from({ length: 144 }, (_, i) => {
              const hoursAgo = 48 + i;
              const visitors = ((thisHour() - hoursAgo) % 24) % 7 === 0 ? 0 : 1 + ((hoursAgo * 7) % 13);
              return { hoursAgo, views: visitors * 2, sessions: visitors, visitors, bounces: 0 };
            });
      return later(hourRows([...older, ...rows], from, to));
    },
    overview: async (from: number, to: number) => {
      if (localStorage.getItem("e2e-fail-overview") === "1")
        throw new Error("Failed to fetch HTTP request: TypeError: Failed to fetch");
      overviewCalls.push({ from, to });
      return later(
        Object.entries(overview)
          .filter(([site]) => {
            const viewer = viewerSites();
            return (signedIn && viewer === null) || readable(site, viewer);
          })
          .map(([site, rows]) => ({
            site,
            hours: hourRows(rows, from, to),
          })),
      );
    },
    realtime: (site: string) => {
      try {
        guard(site);
      } catch (e) {
        return Promise.reject(e);
      }
      const r = (data.realtime as Record<string, (typeof data.realtime)["landing"]>)[site] ?? data.realtime.landing;
      return later({
        live: r.live,
        minutes: r.minutes.map(({ minutesAgo, ...m }) => ({
          minute: thisMinute() - minutesAgo,
          ...m,
        })),
      });
    },
    live: (site: string) => {
      try {
        guard(site);
      } catch (e) {
        return Promise.reject(e);
      }
      return later((data.live as Record<string, number>)[site] ?? data.live.landing);
    },
    listSites: () => (viewerSites() !== null ? Promise.reject(new Error("not an owner")) : later(data.sites)),
    listPublicSites: () => later(noPublicSites() ? [] : data.sites.filter((s) => s.isPublic).map((s) => s.id)),
    addSite: async (id: string, origins: string[]) => {
      if (known(id)) throw new Error("site already exists");
      data.sites.push({ id, origins, isPublic: false, pathPatterns: [] });
      if (noSites) {
        overview[id] = [];
        localStorage.setItem("e2e-added-sites", JSON.stringify(data.sites));
      }
    },
    removeSite: async (id: string) => {
      data.sites = data.sites.filter((s) => s.id !== id);
      delete timeZones[id];
      delete (data.viewers as Record<string, string[]>)[id];
      const all = readGoals();
      if (id in all) {
        delete all[id];
        writeGoals(all);
      }
    },
    siteTimeZone: async (site: string) => {
      if (!known(site)) throw new Error("not authorized");
      const entry = timeZones[site];
      return clone(
        entry
          ? {
              zone: entry.zone,
              offsets: entry.offsets,
              setAt: entry.setAt ?? null,
              since: entry.since ?? null,
            }
          : {
              zone: "UTC",
              offsets: [{ from: 0, minutes: 0 }],
              setAt: null,
              since: null,
            },
      );
    },
    setSiteTimeZone: async (site: string, zone: string, offsets: { from: number; minutes: number }[]) => {
      timeZoneCalls.push(clone({ site, zone, offsets }));
      if (!known(site)) throw new Error("unknown site");
      timeZones[site] = clone({ zone, offsets, setAt: Date.now(), since: timeZones[site]?.since ?? null });
    },
    listGoals: async (site: string) => {
      guard(site);
      return clone(readGoals()[site] ?? []);
    },
    setGoals: async (site: string, list: Goal[]) => {
      await ownerOnly();
      if (!known(site)) throw new Error("unknown site");
      const fail = localStorage.getItem("e2e-fail-set-goals");
      if (fail) throw new Error(fail);
      if (list.length > 20) throw new Error("too many goals");
      const seen = new Set<string>();
      for (const g of list) {
        const len = [...g.name].length;
        if (len < 1 || len > 64) throw new Error(`invalid goal name: ${g.name}`);
        if (seen.has(g.name)) throw new Error(`duplicate goal name: ${g.name}`);
        seen.add(g.name);
      }
      const all = readGoals();
      all[site] = clone(list);
      writeGoals(all);
    },
    listFunnels: async (site: string) => {
      guard(site);
      return clone(readFunnels()[site] ?? []);
    },
    setFunnels: async (site: string, list: Funnel[]) => {
      await ownerOnly();
      if (!known(site)) throw new Error("unknown site");
      const fail = localStorage.getItem("e2e-fail-set-funnels");
      if (fail) throw new Error(fail);
      if (list.length > 10) throw new Error("too many funnels");
      const seen = new Set<string>();
      for (const f of list) {
        const len = [...f.name].length;
        if (len < 1 || len > 64) throw new Error(`invalid funnel name: ${f.name}`);
        if (seen.has(f.name)) throw new Error(`duplicate funnel name: ${f.name}`);
        seen.add(f.name);
        if (f.steps.length < 2 || f.steps.length > 8) throw new Error(`invalid funnel steps: ${f.name}`);
      }
      const all = readFunnels();
      if (list.length === 0) delete all[site];
      else all[site] = clone(list);
      writeFunnels(all);
    },
    setPathPatterns: async (id: string, patterns: string[]) => {
      await ownerOnly();
      const s = data.sites.find((x) => x.id === id);
      if (!s) throw new Error("unknown site");
      // A simple stand-in for the canister rule.
      const bad = patterns.find((p) => !p.startsWith("/"));
      if (bad !== undefined) throw new Error(`invalid path pattern: ${bad}`);
      const distinct = [...new Set(patterns)];
      if (distinct.length > 50) throw new Error("too many path patterns");
      s.pathPatterns = distinct;
    },
    setSitePublic: async (id: string, isPublic: boolean) => {
      const s = data.sites.find((x) => x.id === id);
      if (s) s.isPublic = isPublic;
    },
    deleteSiteData: async (_id: string) => {},
    getOwners: () => later(data.owners),
    addOwner: async (principal: string) => {
      if (!data.owners.includes(principal)) data.owners.push(principal);
    },
    // "e2e-last-owner": another owner left in the meantime, so the canister refuses.
    removeOwner: async (principal: string) => {
      if (data.owners.length <= 1 || localStorage.getItem("e2e-last-owner") === "1")
        throw new Error("cannot remove the last owner");
      data.owners = data.owners.filter((p) => p !== principal);
    },
    listViewers: (site: string) => ownerOnly() ?? later((data.viewers as Record<string, string[]>)[site] ?? []),
    addViewer: async (site: string, principal: string) => {
      await ownerOnly();
      if (!known(site)) throw new Error("unknown site");
      if (principal === "2vxsx-fae") throw new Error("invalid viewer");
      const v = data.viewers as Record<string, string[]>;
      if (!(v[site] ?? []).includes(principal)) v[site] = [...(v[site] ?? []), principal];
    },
    removeViewer: async (site: string, principal: string) => {
      await ownerOnly();
      const v = data.viewers as Record<string, string[]>;
      v[site] = (v[site] ?? []).filter((p) => p !== principal);
    },
    hasOwner: () => later(!noOwner()),
    claimOwner: async (code: string) => {
      if (!signedIn || !noOwner() || code !== SETUP_CODE) throw new Error("invalid setup code");
      localStorage.removeItem("e2e-no-owner");
      localStorage.removeItem("e2e-viewer");
      loseReply();
    },
    printSetupCode: async () => {
      if (!signedIn || !noOwner()) throw new Error("invalid setup code");
    },
    createInvite: async (role: "owner" | { viewer: string }) => {
      await ownerOnly();
      if (role !== "owner" && !known(role.viewer)) throw new Error("unknown site");
      const list = readInvites();
      if (list.length >= 20) throw new Error("too many open invites");
      const id = Number(localStorage.getItem("e2e-invite-id") ?? 0) + 1;
      localStorage.setItem("e2e-invite-id", String(id));
      const secret = id.toString(16).padStart(32, "a");
      const createdAt = nowMs();
      const expiresAt = createdAt + 7 * DAY_MS;
      writeInvites([...list, { id, secret, role, createdAt, expiresAt }]);
      return { id, secret, expiresAt };
    },
    listInvites: async () => {
      await ownerOnly();
      return readInvites().map(({ secret: _secret, ...i }) => ({ ...i, createdBy: data.owners[0] ?? "" }));
    },
    revokeInvite: async (id: number) => {
      await ownerOnly();
      writeInvites(readInvites().filter((i) => i.id !== id));
    },
    // The stub has one identity. In the viewer mode, an accepted invite gives it the role. An owner made the link itself.
    acceptInvite: async (secret: string) => {
      const invite = readInvites().find((i) => i.secret === secret);
      if (!signedIn || !invite) throw new Error("invalid invite");
      // "e2e-lose-only": the call does not reach the canister at all.
      if (localStorage.getItem("e2e-lose-only") === "1") {
        localStorage.removeItem("e2e-lose-only");
        loseReply();
      }
      const viewer = viewerSites();
      if (viewer === null) return { role: invite.role, used: false };
      writeInvites(readInvites().filter((i) => i.id !== invite.id));
      if (invite.role === "owner") localStorage.removeItem("e2e-viewer");
      else localStorage.setItem("e2e-viewer", [...new Set([...viewer, invite.role.viewer])].join(","));
      loseReply();
      return { role: invite.role, used: true };
    },
  });
}

export async function createAuth(_options: { identityProvider?: string } = {}) {
  signedIn = localStorage.getItem("e2e-signed-out") !== "1";
  if (slowMs() > 0) await wait(slowMs() / 2);
  const identity = { getPrincipal: () => ({ toText: () => data.principal }) };
  return {
    isAuthenticated: () => signedIn,
    identity: () => (signedIn ? (identity as never) : null),
    principal: () => (signedIn ? data.principal : null),
    async login() {
      signedIn = true;
    },
    async logout() {
      signedIn = false;
    },
  };
}
