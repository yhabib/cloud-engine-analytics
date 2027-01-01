import { Actor, HttpAgent } from "@icp-sdk/core/agent";
import type { HttpAgentOptions, Identity } from "@icp-sdk/core/agent";
import type { IDL as IDLNamespace } from "@icp-sdk/core/candid";
import { Principal } from "@icp-sdk/core/principal";
import { AuthClient } from "@icp-sdk/auth/client";
import { createNodeKeyStore } from "./node-key-store.ts";
import type {
  Auth,
  Filter as FilterArg,
  FilterOp,
  DurationRow,
  EngagementRow,
  FilteredStats as FilteredStatsResult,
  FullClient,
  Conversions,
  EventProps,
  Funnel,
  FunnelStats,
  Goal,
  HourRow,
  InviteRole,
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
  countries: RawRow[];
  events: RawEventRow[];
  eventDays: RawEventDayRow[];
  durations?: RawDurationRow[];
  rejected: bigint;
  engagement?: RawEngagementRow[];
  pages: RawPageRow[];
  exitPages: RawPageRow[];
};
type RawFunnelStats = { firstDay: [] | [bigint]; partial: boolean; visitors: bigint[] };
type RawConversions = {
  firstDay: [] | [bigint];
  partial: boolean;
  visitors: bigint;
  goals: {
    name: string;
    conversions: bigint;
    visitors: bigint;
    currency: [] | [string];
    revenue: [] | [bigint];
    revenueCount: [] | [bigint];
  }[];
};
type RawEventProps = {
  firstDay: [] | [bigint];
  partial: boolean;
  props: { name: string; values: { value: string; count: bigint; visitors: bigint }[] }[];
};
type RawFilter = { dimension: string; keys: string[]; op: [] | [{ [K in FilterOp]?: null }] };
function rawFilters(filters: FilterArg[]): RawFilter[] {
  return filters.map((f) => ({
    dimension: f.dimension,
    keys: f.keys,
    op: f.op === undefined || f.op === "is" ? [] : [{ [f.op]: null }],
  }));
}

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
  countries: RawRow[];
  events: RawEventRow[];
  pages: RawPageRow[];
  exitPages: RawPageRow[];
};
type RawGoal = { name: string; kind: { event: string } | { path: string }; currency: [] | [string] };
type RawFunnel = { name: string; steps: ({ event: string } | { path: string })[] };
type RawZoneOffset = { from: bigint; minutes: bigint };
type RawSiteTimeZone = { zone: string; offsets: RawZoneOffset[]; setAt: [] | [bigint]; since: [] | [bigint] };
type RawHitDay = { day: bigint; rows: bigint; full: boolean };
type RawInviteRole = { owner: null } | { viewer: string };
type RawInvite = { id: bigint; role: RawInviteRole; createdBy: Principal; createdAt: bigint; expiresAt: bigint };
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
  filtered_stats(
    site: string,
    from: bigint,
    to: bigint,
    filters: RawFilter[],
    recut: [] | [boolean],
  ): Promise<Result<RawFilteredStats>>;
  conversions(site: string, from: bigint, to: bigint, filters: RawFilter[]): Promise<Result<RawConversions>>;
  funnel(site: string, name: string, from: bigint, to: bigint, filters: RawFilter[]): Promise<Result<RawFunnelStats>>;
  event_props(
    site: string,
    from: bigint,
    to: bigint,
    event: string,
    filters: RawFilter[],
  ): Promise<Result<RawEventProps>>;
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
  set_funnels(site: string, funnels: RawFunnel[]): Promise<Result<null>>;
  list_funnels(site: string): Promise<Result<RawFunnel[]>>;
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
  has_owner(): Promise<boolean>;
  claim_owner(code: string): Promise<Result<null>>;
  print_setup_code(): Promise<Result<null>>;
  create_invite(role: RawInviteRole): Promise<Result<{ id: bigint; secret: string; expiresAt: bigint }>>;
  list_invites(): Promise<Result<RawInvite[]>>;
  revoke_invite(id: bigint): Promise<Result<null>>;
  accept_invite(secret: string): Promise<Result<{ role: RawInviteRole; used: boolean }>>;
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
    countries: IDL.Vec(Row),
    to: IDL.Nat,
    total: Count,
    utmSources: IDL.Vec(Row),
    utmMediums: IDL.Vec(Row),
    utmCampaigns: IDL.Vec(Row),
    refs: IDL.Vec(Row),
  });
  const FilterOp = IDL.Variant({ is: IDL.Null, isNot: IDL.Null, contains: IDL.Null });
  const Filter = IDL.Record({ dimension: IDL.Text, keys: IDL.Vec(IDL.Text), op: IDL.Opt(FilterOp) });
  const SiteInfo = IDL.Record({
    id: IDL.Text,
    isPublic: IDL.Bool,
    origins: IDL.Vec(IDL.Text),
    pathPatterns: IDL.Vec(IDL.Text),
  });
  const GoalKind = IDL.Variant({ event: IDL.Text, path: IDL.Text });
  const Goal = IDL.Record({ name: IDL.Text, kind: GoalKind, currency: IDL.Opt(IDL.Text) });
  const FunnelStep = IDL.Variant({ event: IDL.Text, path: IDL.Text });
  const Funnel = IDL.Record({ name: IDL.Text, steps: IDL.Vec(FunnelStep) });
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
    countries: IDL.Vec(Row),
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
  const GoalConversions = IDL.Record({
    name: IDL.Text,
    conversions: IDL.Nat,
    visitors: IDL.Nat,
    currency: IDL.Opt(IDL.Text),
    revenue: IDL.Opt(IDL.Nat),
    revenueCount: IDL.Opt(IDL.Nat),
  });
  const Conversions = IDL.Record({
    firstDay: IDL.Opt(IDL.Nat),
    partial: IDL.Bool,
    visitors: IDL.Nat,
    goals: IDL.Vec(GoalConversions),
  });
  const PropValueRow = IDL.Record({ value: IDL.Text, count: IDL.Nat, visitors: IDL.Nat });
  const PropRows = IDL.Record({ name: IDL.Text, values: IDL.Vec(PropValueRow) });
  const EventProps = IDL.Record({
    firstDay: IDL.Opt(IDL.Nat),
    partial: IDL.Bool,
    props: IDL.Vec(PropRows),
  });
  const FunnelStats = IDL.Record({ firstDay: IDL.Opt(IDL.Nat), partial: IDL.Bool, visitors: IDL.Vec(IDL.Nat) });
  const InviteRole = IDL.Variant({ owner: IDL.Null, viewer: IDL.Text });
  const InviteInfo = IDL.Record({
    id: IDL.Nat,
    role: InviteRole,
    createdBy: IDL.Principal,
    createdAt: IDL.Int,
    expiresAt: IDL.Int,
  });
  const NewInvite = IDL.Record({ id: IDL.Nat, secret: IDL.Text, expiresAt: IDL.Int });
  const AcceptedInvite = IDL.Record({ role: InviteRole, used: IDL.Bool });
  const Result = (T: IDLNamespace.Type) => IDL.Variant({ ok: T, err: IDL.Text });
  return IDL.Service({
    has_owner: IDL.Func([], [IDL.Bool], ["query"]),
    claim_owner: IDL.Func([IDL.Text], [Result(IDL.Null)], []),
    print_setup_code: IDL.Func([], [Result(IDL.Null)], []),
    create_invite: IDL.Func([InviteRole], [Result(NewInvite)], []),
    list_invites: IDL.Func([], [Result(IDL.Vec(InviteInfo))], ["query"]),
    revoke_invite: IDL.Func([IDL.Nat], [Result(IDL.Null)], []),
    accept_invite: IDL.Func([IDL.Text], [Result(AcceptedInvite)], []),
    resources: IDL.Func([], [Result(Resources)], ["query"]),
    version: IDL.Func([], [IDL.Text], ["query"]),
    stats: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat], [Result(Stats)], ["query"]),
    filtered_stats: IDL.Func(
      [IDL.Text, IDL.Nat, IDL.Nat, IDL.Vec(Filter), IDL.Opt(IDL.Bool)],
      [Result(FilteredStats)],
      ["query"],
    ),
    funnel: IDL.Func([IDL.Text, IDL.Text, IDL.Nat, IDL.Nat, IDL.Vec(Filter)], [Result(FunnelStats)], ["query"]),
    conversions: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat, IDL.Vec(Filter)], [Result(Conversions)], ["query"]),
    event_props: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat, IDL.Text, IDL.Vec(Filter)], [Result(EventProps)], ["query"]),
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
    set_funnels: IDL.Func([IDL.Text, IDL.Vec(Funnel)], [Result(IDL.Null)], []),
    list_funnels: IDL.Func([IDL.Text], [Result(IDL.Vec(Funnel))], ["query"]),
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

function toBaseStats(s: RawStats | RawFilteredStats) {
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
    countries: s.countries.map(row),
    events: s.events.map((e) => ({ name: e.name, count: num(e.count), visitors: num(e.visitors) })),
    durations: durationRows(s.durations),
    pages: s.pages.map(pageRow),
    exitPages: s.exitPages.map(pageRow),
  };
}

function toStats(s: RawStats): Stats {
  return {
    ...toBaseStats(s),
    eventDays: s.eventDays.map((e) => ({
      day: num(e.day),
      name: e.name,
      count: num(e.count),
      visitors: num(e.visitors),
    })),
    rejected: num(s.rejected),
    engagement: engagementRows(s.engagement),
  };
}

function toFunnelStats(f: RawFunnelStats): FunnelStats {
  return {
    firstDay: f.firstDay.length === 0 ? null : num(f.firstDay[0]),
    partial: f.partial,
    visitors: f.visitors.map(num),
  };
}

function toConversions(c: RawConversions): Conversions {
  return {
    firstDay: c.firstDay.length === 0 ? null : num(c.firstDay[0]),
    partial: c.partial,
    visitors: num(c.visitors),
    goals: c.goals.map((g) => ({
      name: g.name,
      conversions: num(g.conversions),
      visitors: num(g.visitors),
      currency: g.currency.length === 0 ? null : g.currency[0],
      revenue: g.revenue.length === 0 ? null : num(g.revenue[0]),
      revenueCount: g.revenueCount.length === 0 ? null : num(g.revenueCount[0]),
    })),
  };
}

function toEventProps(e: RawEventProps): EventProps {
  return {
    firstDay: e.firstDay.length === 0 ? null : num(e.firstDay[0]),
    partial: e.partial,
    props: e.props.map((p) => ({
      name: p.name,
      values: p.values.map((v) => ({ value: v.value, count: num(v.count), visitors: num(v.visitors) })),
    })),
  };
}

function toFilteredStats(s: RawFilteredStats): FilteredStatsResult {
  return {
    ...toBaseStats(s),
    firstDay: s.firstDay.length === 0 ? null : num(s.firstDay[0]),
    partial: s.partial,
    hours: s.hours.map(hourRow),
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

const toStep = (s: RawFunnel["steps"][number]): Funnel["steps"][number] =>
  "event" in s ? { event: s.event } : { path: s.path };
const toFunnel = (f: RawFunnel): Funnel => ({ name: f.name, steps: f.steps.map(toStep) });
const fromFunnel = (f: Funnel): RawFunnel => ({ name: f.name, steps: f.steps.map(toStep) });

const toRole = (r: RawInviteRole): InviteRole => ("viewer" in r ? { viewer: r.viewer } : "owner");
// Nanoseconds to milliseconds.
const toMs = (ns: bigint): number => num(ns / 1_000_000n);

const toSite = (s: RawSite): SiteInfo => ({
  id: s.id,
  origins: [...s.origins],
  isPublic: Boolean(s.isPublic),
  pathPatterns: [...(s.pathPatterns ?? [])],
});

// The agent puts the stack of a network error in its message: "at f (url:1:2)" lines in Chromium, "f@url:1:2" in
// Firefox and Safari. The stack is not for a reader, so it goes.
const STACK_FRAMES = /\n\s*at .*|\S*@\S+:\d+:\d+/g;

// A canister error comes from the `err` of a Result (see `unwrap`). `toError` is for real
// call failures (network errors, or a trap for any other reason): it keeps the trap text, e.g. from
// `... Reject text: Canister trapped: some reason`.
function toError(e: unknown): Error {
  // An unknown thrown value: read message / reject_message when present.
  const err = e as { message?: unknown; reject_message?: unknown } | null | undefined;
  const raw = String((err && (err.message ?? err.reject_message)) ?? e ?? "").replace(STACK_FRAMES, "");
  const m = raw.match(/Reject text:\s*([\s\S]*?)(?:\n|$)/i);
  let text = (m ? m[1] : raw).trim();
  const trap = text.match(/trapped(?: explicitly)?:\s*([\s\S]*)$/i);
  if (trap) text = trap[1].trim();
  return new Error(text.replace(/\s*:$/, "") || "request failed");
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

type NodeKeyStore = NonNullable<HttpAgentOptions["subnetNodeKeyExpirableStore"]>;
let nodeKeyStore: NodeKeyStore | undefined | null = null;

// One agent per host for the anonymous identity, and one per host for each identity object. Each agent
// fetches the subnet node keys before its first verified query, so a shared agent fetches them one time.
// The WeakMap does not keep an identity alive: after sign-out, the agents of that identity go with it.
const anonymousAgents = new Map<string, Promise<HttpAgent>>();
const identityAgents = new WeakMap<Identity, Map<string, Promise<HttpAgent>>>();

export function sharedAgent(host: string, identity?: Identity): Promise<HttpAgent> {
  let agents = anonymousAgents;
  if (identity) {
    agents = identityAgents.get(identity) ?? new Map();
    identityAgents.set(identity, agents);
  }
  const cached = agents.get(host);
  if (cached) return cached;
  if (nodeKeyStore === null) nodeKeyStore = createNodeKeyStore();
  const agent = HttpAgent.create({
    host,
    ...(identity ? { identity } : {}),
    ...(nodeKeyStore ? { subnetNodeKeyExpirableStore: nodeKeyStore } : {}),
  });
  agents.set(host, agent);
  agent.catch(() => {
    if (agents.get(host) === agent) agents.delete(host);
  });
  return agent;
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
      // Callers (settings) pass the identity as unknown; it is an Identity at runtime.
      const agent = await sharedAgent(host ?? window.location.origin, identity as Identity | undefined);
      // The actor from createActor is untyped: cast it to the methods used here.
      real = Actor.createActor(idlFactory as unknown as IDLNamespace.InterfaceFactory, {
        agent,
        canisterId: canisterId as string,
      }) as unknown as CanisterActor;
    }
    return real;
  };
  const run = <T>(fn: (a: CanisterActor) => Promise<T>) => call(async () => fn(await getActor()));
  const ok = <T>(fn: (a: CanisterActor) => Promise<Result<T>>) => run(async (a) => unwrap(await fn(a)));
  const unit = (fn: (a: CanisterActor) => Promise<Result<null>>) => ok(fn).then(() => {});
  return {
    version: () => run((a) => a.version()),
    resources: () =>
      ok((a) => a.resources()).then((r) => ({
        cycles: num(r.cycles),
        stableMemoryBytes: num(r.stableMemoryBytes),
        memoryBytes: num(r.memoryBytes),
        memoryLimitBytes: r.memoryLimitBytes.length ? num(r.memoryLimitBytes[0]) : null,
        lowMemory: r.lowMemory.length ? r.lowMemory[0] : null,
      })),
    stats: (site, from, to) => ok((a) => a.stats(site, BigInt(from), BigInt(to))).then(toStats),
    filteredStats: (site, from, to, filters, recut) =>
      ok((a) =>
        a.filtered_stats(site, BigInt(from), BigInt(to), rawFilters(filters), recut === true ? [true] : []),
      ).then(toFilteredStats),
    conversions: (site, from, to, filters) =>
      ok((a) => a.conversions(site, BigInt(from), BigInt(to), rawFilters(filters))).then(toConversions),
    funnel: (site, name, from, to, filters) =>
      ok((a) => a.funnel(site, name, BigInt(from), BigInt(to), rawFilters(filters))).then(toFunnelStats),
    eventProps: (site, from, to, event, filters) =>
      ok((a) => a.event_props(site, BigInt(from), BigInt(to), event, rawFilters(filters))).then(toEventProps),
    hourly: (site, fromHour, toHour) =>
      ok((a) => a.hourly(site, BigInt(fromHour), BigInt(toHour))).then((rs) => rs.map(hourRow)),
    overview: (fromHour, toHour) =>
      ok((a) => a.overview(BigInt(fromHour), BigInt(toHour))).then((es) =>
        es.map((e) => ({ site: e.site, hours: e.hours.map(hourRow) })),
      ),
    realtime: (site) => ok((a) => a.realtime(site)).then(toRealtime),
    live: (site) => ok((a) => a.live(site)).then(num),
    listSites: () => ok((a) => a.list_sites()).then((rs) => rs.map(toSite)),
    listPublicSites: () => run((a) => a.list_public_sites()).then((rs) => [...rs]),
    addSite: (id, origins) => unit((a) => a.add_site(id, origins)),
    removeSite: (id) => unit((a) => a.remove_site(id)),
    siteTimeZone: (site) =>
      ok((a) => a.site_time_zone(site)).then((r) => ({
        zone: r.zone,
        offsets: r.offsets.map((o) => ({ from: num(o.from), minutes: num(o.minutes) })),
        setAt: r.setAt.length === 0 ? null : num(r.setAt[0] / 1_000_000n),
        since: !r.since || r.since.length === 0 ? null : num(r.since[0]),
      })),
    setSiteTimeZone: (site, zone, offsets) =>
      unit((a) =>
        a.set_site_time_zone(
          site,
          zone,
          offsets.map((o) => ({ from: BigInt(o.from), minutes: BigInt(o.minutes) })),
        ),
      ),
    setPathPatterns: (id, patterns) => unit((a) => a.set_path_patterns(id, patterns)),
    listGoals: (site) => ok((a) => a.list_goals(site)).then((rs) => rs.map(toGoal)),
    setGoals: (site, goals) => unit((a) => a.set_goals(site, goals.map(fromGoal))),
    listFunnels: (site) => ok((a) => a.list_funnels(site)).then((rs) => rs.map(toFunnel)),
    setFunnels: (site, funnels) => unit((a) => a.set_funnels(site, funnels.map(fromFunnel))),
    setSitePublic: (id, isPublic) => unit((a) => a.set_site_public(id, Boolean(isPublic))),
    deleteSiteData: (id) => unit((a) => a.delete_site_data(id)),
    getOwners: () => ok((a) => a.get_owners()).then((ps) => ps.map((p) => p.toText())),
    addOwner: (principal) => unit((a) => a.add_owner(parsePrincipal(principal))),
    removeOwner: (principal) => unit((a) => a.remove_owner(parsePrincipal(principal))),
    listViewers: (site) => ok((a) => a.list_viewers(site)).then((ps) => ps.map((p) => p.toText())),
    addViewer: (site, principal) => unit((a) => a.add_viewer(site, parsePrincipal(principal))),
    removeViewer: (site, principal) => unit((a) => a.remove_viewer(site, parsePrincipal(principal))),
    hasOwner: () => run((a) => a.has_owner()),
    claimOwner: (code) => unit((a) => a.claim_owner(code)),
    printSetupCode: () => unit((a) => a.print_setup_code()),
    createInvite: (role) =>
      ok((a) => a.create_invite(role === "owner" ? { owner: null } : { viewer: role.viewer })).then((r) => ({
        id: num(r.id),
        secret: r.secret,
        expiresAt: toMs(r.expiresAt),
      })),
    listInvites: () =>
      ok((a) => a.list_invites()).then((rs) =>
        rs.map((r) => ({
          id: num(r.id),
          role: toRole(r.role),
          createdBy: r.createdBy.toText(),
          createdAt: toMs(r.createdAt),
          expiresAt: toMs(r.expiresAt),
        })),
      ),
    revokeInvite: (id) => unit((a) => a.revoke_invite(BigInt(id))),
    acceptInvite: (secret) => ok((a) => a.accept_invite(secret)).then((r) => ({ role: toRole(r.role), used: r.used })),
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
