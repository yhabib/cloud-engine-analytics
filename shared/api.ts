import { Actor, HttpAgent } from "@icp-sdk/core/agent";
import type { Identity } from "@icp-sdk/core/agent";
import type { IDL as IDLNamespace } from "@icp-sdk/core/candid";
import { Principal } from "@icp-sdk/core/principal";
import { AuthClient } from "@icp-sdk/auth/client";
import type {
  Auth,
  Filter as FilterArg,
  DurationRow,
  EngagementRow,
  FilteredStats as FilteredStatsResult,
  FullClient,
  Conversions,
  Goal,
  HourRow,
  PageRow,
  Realtime,
  SiteInfo,
  Stats,
} from "./api-types.ts";

export type { FullClient };

const II_CANISTER_ID = "rdmx6-jaaaa-aaaaa-aaadq-cai";
const DEFAULT_PROVIDER = "https://id.ai";

// Raw canister replies: Nat fields arrive as bigint.
type RawRow = { key: string; views: bigint; sessions: bigint; visitors: bigint };
type RawCount = { views: bigint; sessions: bigint; visitors: bigint; bounces: bigint };
type RawPageRow = { key: string; views: bigint; sessions: bigint; exits: bigint; bounces: bigint };
type RawHourRow = RawCount & { hour: bigint };
type RawSiteHours = { site: string; hours: RawHourRow[] };
type RawMinuteRow = { minute: bigint; views: bigint; visitors: bigint };
type RawRealtime = { live: bigint; minutes: RawMinuteRow[] };
type RawSite = { id: string; origins: string[]; isPublic: boolean; pathPatterns?: string[] };
type RawEventRow = { name: string; count: bigint; visitors: bigint };
type RawEventDayRow = { day: bigint; name: string; count: bigint; visitors: bigint };
type RawDurationRow = { day: bigint; seconds: bigint };
type RawEngagementRow = { key: string; seconds: bigint; depth: bigint; count: bigint };
type RawStats = {
  site: string;
  from: bigint;
  to: bigint;
  total: RawCount;
  days: (RawCount & { day: bigint })[];
  paths: RawRow[];
  referrers: RawRow[];
  utmSources: RawRow[];
  utmMediums: RawRow[];
  utmCampaigns: RawRow[];
  refs: RawRow[];
  devices: RawRow[];
  browsers: RawRow[];
  oses: RawRow[];
  languages: RawRow[];
  timeZones: RawRow[];
  events: RawEventRow[];
  eventDays: RawEventDayRow[];
  durations?: RawDurationRow[];
  rejected: bigint;
  engagement?: RawEngagementRow[];
  pages: RawPageRow[];
  exitPages: RawPageRow[];
};
type RawConversions = {
  firstDay: [] | [bigint];
  partial: boolean;
  visitors: bigint;
  goals: { name: string; conversions: bigint; visitors: bigint }[];
};
type RawFilteredStats = {
  site: string;
  from: bigint;
  to: bigint;
  firstDay: [] | [bigint];
  partial: boolean;
  total: RawCount;
  days: (RawCount & { day: bigint })[];
  hours: RawHourRow[];
  durations?: RawDurationRow[];
  paths: RawRow[];
  referrers: RawRow[];
  utmSources: RawRow[];
  utmMediums: RawRow[];
  utmCampaigns: RawRow[];
  refs: RawRow[];
  devices: RawRow[];
  browsers: RawRow[];
  oses: RawRow[];
  languages: RawRow[];
  timeZones: RawRow[];
  events: RawEventRow[];
  pages: RawPageRow[];
  exitPages: RawPageRow[];
};
type RawGoal = { name: string; kind: { event: string } | { path: string }; currency: [] | [string] };
type RawZoneOffset = { from: bigint; minutes: bigint };
type RawSiteTimeZone = { zone: string; offsets: RawZoneOffset[]; setAt: [] | [bigint]; since: [] | [bigint] };
type RawHitDay = { day: bigint; rows: bigint; full: boolean };
type Result<T> = { ok: T } | { err: string };

/** The methods of the actor that the client calls (Actor.createActor returns an untyped actor). */
type CanisterActor = {
  version(): Promise<string>;
  resources(): Promise<
    Result<{
      cycles: bigint;
      stableMemoryBytes: bigint;
      memoryBytes: bigint;
      memoryLimitBytes: [] | [bigint];
      lowMemory: [] | [boolean];
    }>
  >;
  stats(site: string, from: bigint, to: bigint): Promise<Result<RawStats>>;
  filtered_stats(site: string, from: bigint, to: bigint, filters: FilterArg[]): Promise<Result<RawFilteredStats>>;
  conversions(site: string, from: bigint, to: bigint, filters: FilterArg[]): Promise<Result<RawConversions>>;
  hourly(site: string, from: bigint, to: bigint): Promise<Result<RawHourRow[]>>;
  overview(from: bigint, to: bigint): Promise<Result<RawSiteHours[]>>;
  realtime(site: string): Promise<Result<RawRealtime>>;
  live(site: string): Promise<Result<bigint>>;
  raw_hit_days(site: string): Promise<Result<RawHitDay[]>>;
  list_sites(): Promise<Result<RawSite[]>>;
  list_public_sites(): Promise<string[]>;
  add_site(id: string, origins: string[]): Promise<Result<null>>;
  remove_site(id: string): Promise<Result<null>>;
  set_path_patterns(id: string, patterns: string[]): Promise<Result<null>>;
  set_goals(site: string, goals: RawGoal[]): Promise<Result<null>>;
  list_goals(site: string): Promise<Result<RawGoal[]>>;
  set_site_time_zone(site: string, zone: string, offsets: RawZoneOffset[]): Promise<Result<null>>;
  site_time_zone(site: string): Promise<Result<RawSiteTimeZone>>;
  set_site_public(id: string, isPublic: boolean): Promise<Result<null>>;
  delete_site_data(id: string): Promise<Result<null>>;
  get_owners(): Promise<Result<Principal[]>>;
  add_owner(p: Principal): Promise<Result<null>>;
  remove_owner(p: Principal): Promise<Result<null>>;
  list_viewers(site: string): Promise<Result<Principal[]>>;
  add_viewer(site: string, p: Principal): Promise<Result<null>>;
  remove_viewer(site: string, p: Principal): Promise<Result<null>>;
};

// Hand-written to match canister/analytics.did (only the methods the dashboard calls).
export const idlFactory = ({ IDL }: { IDL: typeof IDLNamespace }) => {
  const Count = IDL.Record({
    bounces: IDL.Nat,
    sessions: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const Row = IDL.Record({
    key: IDL.Text,
    sessions: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const DayRow = IDL.Record({
    bounces: IDL.Nat,
    day: IDL.Nat,
    sessions: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const EventRow = IDL.Record({
    count: IDL.Nat,
    name: IDL.Text,
    visitors: IDL.Nat,
  });
  const EventDayRow = IDL.Record({
    count: IDL.Nat,
    day: IDL.Nat,
    name: IDL.Text,
    visitors: IDL.Nat,
  });
  const PageRow = IDL.Record({
    bounces: IDL.Nat,
    exits: IDL.Nat,
    key: IDL.Text,
    sessions: IDL.Nat,
    views: IDL.Nat,
  });
  const DurationRow = IDL.Record({
    day: IDL.Nat,
    seconds: IDL.Nat,
  });
  const EngagementRow = IDL.Record({
    count: IDL.Nat,
    depth: IDL.Nat,
    key: IDL.Text,
    seconds: IDL.Nat,
  });
  const Stats = IDL.Record({
    browsers: IDL.Vec(Row),
    days: IDL.Vec(DayRow),
    devices: IDL.Vec(Row),
    durations: IDL.Vec(DurationRow),
    engagement: IDL.Vec(EngagementRow),
    eventDays: IDL.Vec(EventDayRow),
    events: IDL.Vec(EventRow),
    exitPages: IDL.Vec(PageRow),
    from: IDL.Nat,
    languages: IDL.Vec(Row),
    oses: IDL.Vec(Row),
    pages: IDL.Vec(PageRow),
    paths: IDL.Vec(Row),
    referrers: IDL.Vec(Row),
    rejected: IDL.Nat,
    site: IDL.Text,
    timeZones: IDL.Vec(Row),
    to: IDL.Nat,
    total: Count,
    utmSources: IDL.Vec(Row),
    utmMediums: IDL.Vec(Row),
    utmCampaigns: IDL.Vec(Row),
    refs: IDL.Vec(Row),
  });
  const Filter = IDL.Record({ dimension: IDL.Text, keys: IDL.Vec(IDL.Text) });
  const SiteInfo = IDL.Record({
    id: IDL.Text,
    isPublic: IDL.Bool,
    origins: IDL.Vec(IDL.Text),
    pathPatterns: IDL.Vec(IDL.Text),
  });
  const GoalKind = IDL.Variant({ event: IDL.Text, path: IDL.Text });
  const Goal = IDL.Record({ name: IDL.Text, kind: GoalKind, currency: IDL.Opt(IDL.Text) });
  const HourRow = IDL.Record({
    bounces: IDL.Nat,
    hour: IDL.Nat,
    sessions: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const FilteredStats = IDL.Record({
    browsers: IDL.Vec(Row),
    days: IDL.Vec(DayRow),
    devices: IDL.Vec(Row),
    durations: IDL.Vec(DurationRow),
    events: IDL.Vec(EventRow),
    exitPages: IDL.Vec(PageRow),
    firstDay: IDL.Opt(IDL.Nat),
    from: IDL.Nat,
    hours: IDL.Vec(HourRow),
    languages: IDL.Vec(Row),
    oses: IDL.Vec(Row),
    pages: IDL.Vec(PageRow),
    partial: IDL.Bool,
    paths: IDL.Vec(Row),
    referrers: IDL.Vec(Row),
    refs: IDL.Vec(Row),
    site: IDL.Text,
    timeZones: IDL.Vec(Row),
    to: IDL.Nat,
    total: Count,
    utmSources: IDL.Vec(Row),
    utmMediums: IDL.Vec(Row),
    utmCampaigns: IDL.Vec(Row),
  });
  const RawHitDay = IDL.Record({ day: IDL.Nat, full: IDL.Bool, rows: IDL.Nat });
  const SiteHours = IDL.Record({ site: IDL.Text, hours: IDL.Vec(HourRow) });
  const MinuteRow = IDL.Record({
    minute: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const Realtime = IDL.Record({ live: IDL.Nat, minutes: IDL.Vec(MinuteRow) });
  const Resources = IDL.Record({
    cycles: IDL.Nat,
    memoryBytes: IDL.Nat,
    stableMemoryBytes: IDL.Nat,
    memoryLimitBytes: IDL.Opt(IDL.Nat),
    lowMemory: IDL.Opt(IDL.Bool),
  });
  const ZoneOffset = IDL.Record({ from: IDL.Int, minutes: IDL.Int });
  const SiteTimeZone = IDL.Record({
    zone: IDL.Text,
    offsets: IDL.Vec(ZoneOffset),
    setAt: IDL.Opt(IDL.Int),
    since: IDL.Opt(IDL.Nat),
  });
  const GoalConversions = IDL.Record({ name: IDL.Text, conversions: IDL.Nat, visitors: IDL.Nat });
  const Conversions = IDL.Record({
    firstDay: IDL.Opt(IDL.Nat),
    partial: IDL.Bool,
    visitors: IDL.Nat,
    goals: IDL.Vec(GoalConversions),
  });
  const Result = (T: IDLNamespace.Type) => IDL.Variant({ ok: T, err: IDL.Text });
  return IDL.Service({
    resources: IDL.Func([], [Result(Resources)], ["query"]),
    version: IDL.Func([], [IDL.Text], ["query"]),
    stats: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat], [Result(Stats)], ["query"]),
    filtered_stats: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat, IDL.Vec(Filter)], [Result(FilteredStats)], ["query"]),
    conversions: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat, IDL.Vec(Filter)], [Result(Conversions)], ["query"]),
    hourly: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat], [Result(IDL.Vec(HourRow))], ["query"]),
    overview: IDL.Func([IDL.Nat, IDL.Nat], [Result(IDL.Vec(SiteHours))], ["query"]),
    realtime: IDL.Func([IDL.Text], [Result(Realtime)], ["query"]),
    live: IDL.Func([IDL.Text], [Result(IDL.Nat)], ["query"]),
    raw_hit_days: IDL.Func([IDL.Text], [Result(IDL.Vec(RawHitDay))], ["query"]),
    list_sites: IDL.Func([], [Result(IDL.Vec(SiteInfo))], ["query"]),
    list_public_sites: IDL.Func([], [IDL.Vec(IDL.Text)], ["query"]),
    add_site: IDL.Func([IDL.Text, IDL.Vec(IDL.Text)], [Result(IDL.Null)], []),
    remove_site: IDL.Func([IDL.Text], [Result(IDL.Null)], []),
    set_site_time_zone: IDL.Func([IDL.Text, IDL.Text, IDL.Vec(ZoneOffset)], [Result(IDL.Null)], []),
    site_time_zone: IDL.Func([IDL.Text], [Result(SiteTimeZone)], ["query"]),
    set_goals: IDL.Func([IDL.Text, IDL.Vec(Goal)], [Result(IDL.Null)], []),
    list_goals: IDL.Func([IDL.Text], [Result(IDL.Vec(Goal))], ["query"]),
    set_path_patterns: IDL.Func([IDL.Text, IDL.Vec(IDL.Text)], [Result(IDL.Null)], []),
    set_site_public: IDL.Func([IDL.Text, IDL.Bool], [Result(IDL.Null)], []),
    delete_site_data: IDL.Func([IDL.Text], [Result(IDL.Null)], []),
    get_owners: IDL.Func([], [Result(IDL.Vec(IDL.Principal))], ["query"]),
    add_owner: IDL.Func([IDL.Principal], [Result(IDL.Null)], []),
    add_viewer: IDL.Func([IDL.Text, IDL.Principal], [Result(IDL.Null)], []),
    list_viewers: IDL.Func([IDL.Text], [Result(IDL.Vec(IDL.Principal))], ["query"]),
    remove_viewer: IDL.Func([IDL.Text, IDL.Principal], [Result(IDL.Null)], []),
    remove_owner: IDL.Func([IDL.Principal], [Result(IDL.Null)], []),
  });
};

const num = (n: bigint | number): number => Number(n);
const row = (r: RawRow) => ({
  key: r.key,
  views: num(r.views),
  sessions: num(r.sessions),
  visitors: num(r.visitors),
});
const count = (c: RawCount) => ({
  views: num(c.views),
  sessions: num(c.sessions),
  visitors: num(c.visitors),
  bounces: num(c.bounces),
});

const pageRow = (p: RawPageRow): PageRow => ({
  key: p.key,
  views: num(p.views),
  sessions: num(p.sessions),
  exits: num(p.exits),
  bounces: num(p.bounces),
});

function durationRows(rows: RawDurationRow[] | undefined): DurationRow[] {
  return (rows ?? []).map((r) => ({ day: num(r.day), seconds: num(r.seconds) }));
}

function engagementRows(rows: RawEngagementRow[] | undefined): EngagementRow[] {
  return (rows ?? []).map((r) => ({
    key: r.key,
    seconds: num(r.seconds),
    depth: num(r.depth),
    count: num(r.count),
  }));
}

function toStats(s: RawStats): Stats {
  return {
    site: s.site,
    from: num(s.from),
    to: num(s.to),
    total: count(s.total),
    days: s.days.map((d) => ({ day: num(d.day), ...count(d) })),
    paths: s.paths.map(row),
    referrers: s.referrers.map(row),
    utmSources: s.utmSources.map(row),
    utmMediums: s.utmMediums.map(row),
    utmCampaigns: s.utmCampaigns.map(row),
    refs: s.refs.map(row),
    devices: s.devices.map(row),
    browsers: s.browsers.map(row),
    oses: s.oses.map(row),
    languages: s.languages.map(row),
    timeZones: s.timeZones.map(row),
    events: s.events.map((e) => ({
      name: e.name,
      count: num(e.count),
      visitors: num(e.visitors),
    })),
    eventDays: s.eventDays.map((e) => ({
      day: num(e.day),
      name: e.name,
      count: num(e.count),
      visitors: num(e.visitors),
    })),
    durations: durationRows(s.durations),
    rejected: num(s.rejected),
    engagement: engagementRows(s.engagement),
    pages: s.pages.map(pageRow),
    exitPages: s.exitPages.map(pageRow),
  };
}

function toConversions(c: RawConversions): Conversions {
  return {
    firstDay: c.firstDay.length === 0 ? null : num(c.firstDay[0]),
    partial: c.partial,
    visitors: num(c.visitors),
    goals: c.goals.map((g) => ({ name: g.name, conversions: num(g.conversions), visitors: num(g.visitors) })),
  };
}

function toFilteredStats(s: RawFilteredStats): FilteredStatsResult {
  return {
    site: s.site,
    from: num(s.from),
    to: num(s.to),
    firstDay: s.firstDay.length === 0 ? null : num(s.firstDay[0]),
    partial: s.partial,
    total: count(s.total),
    days: s.days.map((d) => ({ day: num(d.day), ...count(d) })),
    hours: s.hours.map(hourRow),
    durations: durationRows(s.durations),
    paths: s.paths.map(row),
    referrers: s.referrers.map(row),
    utmSources: s.utmSources.map(row),
    utmMediums: s.utmMediums.map(row),
    utmCampaigns: s.utmCampaigns.map(row),
    refs: s.refs.map(row),
    devices: s.devices.map(row),
    browsers: s.browsers.map(row),
    oses: s.oses.map(row),
    languages: s.languages.map(row),
    timeZones: s.timeZones.map(row),
    events: s.events.map((e) => ({ name: e.name, count: num(e.count), visitors: num(e.visitors) })),
    pages: s.pages.map(pageRow),
    exitPages: s.exitPages.map(pageRow),
  };
}

const hourRow = (h: RawHourRow): HourRow => ({
  hour: num(h.hour),
  views: num(h.views),
  sessions: num(h.sessions),
  visitors: num(h.visitors),
  bounces: num(h.bounces),
});
const toRealtime = (r: RawRealtime): Realtime => ({
  live: num(r.live),
  minutes: r.minutes.map((m) => ({
    minute: num(m.minute),
    views: num(m.views),
    visitors: num(m.visitors),
  })),
});

const toGoal = (g: RawGoal): Goal => ({
  name: g.name,
  kind: "event" in g.kind ? { event: g.kind.event } : { path: g.kind.path },
  currency: g.currency.length === 0 ? null : g.currency[0],
});
const fromGoal = (g: Goal): RawGoal => ({
  name: g.name,
  kind: "event" in g.kind ? { event: g.kind.event } : { path: g.kind.path },
  currency: g.currency === null ? [] : [g.currency],
});

const toSite = (s: RawSite): SiteInfo => ({
  id: s.id,
  origins: [...s.origins],
  isPublic: Boolean(s.isPublic),
  pathPatterns: [...(s.pathPatterns ?? [])],
});

// A canister error comes from the `err` of a Result (see `unwrap`). `toError` is for real
// call failures (network errors, or a trap for any other reason): it keeps the trap text, e.g. from
// `... Reject text: Canister trapped: some reason`.
function toError(e: unknown): Error {
  // An unknown thrown value: read message / reject_message when present.
  const err = e as { message?: unknown; reject_message?: unknown } | null | undefined;
  const raw = String((err && (err.message ?? err.reject_message)) ?? e ?? "");
  const m = raw.match(/Reject text:\s*([\s\S]*?)(?:\n|$)/i);
  let text = (m ? m[1] : raw).trim();
  const trap = text.match(/trapped(?: explicitly)?:\s*([\s\S]*)$/i);
  if (trap) text = trap[1].trim();
  return new Error(text || "request failed");
}

// Returns the value of `{ ok }`; throws an Error with the text of `{ err }`.
function unwrap<T>(result: Result<T>): T {
  if ("ok" in result) return result.ok;
  throw new Error(result.err);
}

async function call<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw toError(e);
  }
}

function parsePrincipal(text: unknown): Principal {
  try {
    return Principal.fromText(String(text));
  } catch {
    throw new Error("invalid principal");
  }
}

export function createClient({
  canisterId,
  identity,
  host,
  actor,
}: {
  canisterId?: string;
  identity?: unknown;
  host?: string;
  actor?: unknown;
} = {}): FullClient {
  // A fake actor (tests) or the real one; typed by the methods the client calls.
  let real = actor as CanisterActor | undefined;
  const getActor = async () => {
    if (!real) {
      const agent = await HttpAgent.create({
        host: host ?? window.location.origin,
        // Callers (settings) pass the identity as unknown; it is an Identity at runtime.
        ...(identity ? { identity: identity as Identity } : {}),
      });
      // The actor from createActor is untyped: cast it to the methods used here.
      real = Actor.createActor(idlFactory as unknown as IDLNamespace.InterfaceFactory, {
        agent,
        canisterId: canisterId as string,
      }) as unknown as CanisterActor;
    }
    return real;
  };
  return {
    version: () => call(async () => (await getActor()).version()),
    resources: () =>
      call(async () => {
        const r = unwrap(await (await getActor()).resources());
        return {
          cycles: Number(r.cycles),
          stableMemoryBytes: Number(r.stableMemoryBytes),
          memoryBytes: Number(r.memoryBytes),
          memoryLimitBytes: r.memoryLimitBytes.length ? Number(r.memoryLimitBytes[0]) : null,
          lowMemory: r.lowMemory.length ? r.lowMemory[0] : null,
        };
      }),
    stats: (site, from, to) =>
      call(async () => toStats(unwrap(await (await getActor()).stats(site, BigInt(from), BigInt(to))))),
    filteredStats: (site, from, to, filters) =>
      call(async () =>
        toFilteredStats(unwrap(await (await getActor()).filtered_stats(site, BigInt(from), BigInt(to), filters))),
      ),
    conversions: (site, from, to, filters) =>
      call(async () =>
        toConversions(unwrap(await (await getActor()).conversions(site, BigInt(from), BigInt(to), filters))),
      ),
    hourly: (site, fromHour, toHour) =>
      call(async () => unwrap(await (await getActor()).hourly(site, BigInt(fromHour), BigInt(toHour))).map(hourRow)),
    overview: (fromHour, toHour) =>
      call(async () =>
        unwrap(await (await getActor()).overview(BigInt(fromHour), BigInt(toHour))).map((e) => ({
          site: e.site,
          hours: e.hours.map(hourRow),
        })),
      ),
    realtime: (site) => call(async () => toRealtime(unwrap(await (await getActor()).realtime(site)))),
    live: (site) => call(async () => num(unwrap(await (await getActor()).live(site)))),
    listSites: () => call(async () => unwrap(await (await getActor()).list_sites()).map(toSite)),
    listPublicSites: () => call(async () => [...(await (await getActor()).list_public_sites())]),
    addSite: (id, origins) =>
      call(async () => {
        unwrap(await (await getActor()).add_site(id, origins));
      }),
    removeSite: (id) =>
      call(async () => {
        unwrap(await (await getActor()).remove_site(id));
      }),
    siteTimeZone: (site) =>
      call(async () => {
        const r = unwrap(await (await getActor()).site_time_zone(site));
        return {
          zone: r.zone,
          offsets: r.offsets.map((o) => ({ from: Number(o.from), minutes: Number(o.minutes) })),
          setAt: r.setAt.length === 0 ? null : Number(r.setAt[0] / 1_000_000n),
        };
      }),
    setSiteTimeZone: (site, zone, offsets) =>
      call(async () => {
        unwrap(
          await (await getActor()).set_site_time_zone(
            site,
            zone,
            offsets.map((o) => ({ from: BigInt(o.from), minutes: BigInt(o.minutes) })),
          ),
        );
      }),
    setPathPatterns: (id, patterns) =>
      call(async () => {
        unwrap(await (await getActor()).set_path_patterns(id, patterns));
      }),
    listGoals: (site) => call(async () => unwrap(await (await getActor()).list_goals(site)).map(toGoal)),
    setGoals: (site, goals) =>
      call(async () => {
        unwrap(await (await getActor()).set_goals(site, goals.map(fromGoal)));
      }),
    setSitePublic: (id, isPublic) =>
      call(async () => {
        unwrap(await (await getActor()).set_site_public(id, Boolean(isPublic)));
      }),
    deleteSiteData: (id) =>
      call(async () => {
        unwrap(await (await getActor()).delete_site_data(id));
      }),
    getOwners: () => call(async () => unwrap(await (await getActor()).get_owners()).map((p) => p.toText())),
    addOwner: (principal) =>
      call(async () => {
        const p = parsePrincipal(principal);
        unwrap(await (await getActor()).add_owner(p));
      }),
    removeOwner: (principal) =>
      call(async () => {
        const p = parsePrincipal(principal);
        unwrap(await (await getActor()).remove_owner(p));
      }),
    listViewers: (site) => call(async () => unwrap(await (await getActor()).list_viewers(site)).map((p) => p.toText())),
    addViewer: (site, principal) =>
      call(async () => {
        const p = parsePrincipal(principal);
        unwrap(await (await getActor()).add_viewer(site, p));
      }),
    removeViewer: (site, principal) =>
      call(async () => {
        const p = parsePrincipal(principal);
        unwrap(await (await getActor()).remove_viewer(site, p));
      }),
  };
}

export async function createAuth({ identityProvider = DEFAULT_PROVIDER } = {}): Promise<Auth> {
  const options =
    identityProvider === DEFAULT_PROVIDER
      ? {}
      : {
          identityProvider: {
            authorizeUrl: `${String(identityProvider).replace(/\/+$/, "")}/authorize`,
            canisterId: II_CANISTER_ID,
          },
        };
  const client = new AuthClient(options);
  await client.ready();
  let current = client.isAuthenticated() ? await client.getIdentity() : null;
  return {
    isAuthenticated: () => current !== null && client.isAuthenticated(),
    identity: () => (client.isAuthenticated() ? current : null),
    principal: () => (client.isAuthenticated() ? (client.getPrincipal()?.toText() ?? null) : null),
    async login() {
      try {
        current = await client.signIn();
      } catch (e) {
        throw new Error(String((e && (e as Error).message) || "Sign-in failed"));
      }
    },
    async logout() {
      await client.signOut();
      current = null;
    },
  };
}
