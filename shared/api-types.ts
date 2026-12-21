// Shared types for the dashboard and the settings page. Types only: no runtime code.
import type { Identity } from "@icp-sdk/core/agent";

export type { Identity };

export type Count = { views: number; sessions: number; visitors: number; bounces: number };
export type Row = { key: string; views: number; sessions: number; visitors: number };
export type PageRow = { key: string; views: number; sessions: number; exits: number; bounces: number };
export type DayRow = Count & { day: number };
export type DurationRow = { day: number; seconds: number };
export type EngagementRow = { key: string; seconds: number; depth: number; count: number };
export type HourRow = Count & { hour: number };
export type EventRow = { name: string; count: number; visitors: number };
export type EventDayRow = { day: number; name: string; count: number; visitors: number };
export type MinuteRow = { minute: number; views: number; visitors: number };
export type Stats = {
  site: string;
  from: number;
  to: number;
  total: Count;
  days: DayRow[];
  paths: Row[];
  referrers: Row[];
  utmSources: Row[];
  utmMediums: Row[];
  utmCampaigns: Row[];
  refs: Row[];
  devices: Row[];
  browsers: Row[];
  oses: Row[];
  languages: Row[];
  timeZones: Row[];
  countries: Row[];
  events: EventRow[];
  eventDays: EventDayRow[];
  durations: DurationRow[];
  rejected: number;
  engagement: EngagementRow[];
  pages: PageRow[];
  exitPages: PageRow[];
};
export type FilterOp = "is" | "isNot" | "contains";
export type FilterDimension =
  | "path"
  | "entryPage"
  | "referrer"
  | "utmSource"
  | "utmMedium"
  | "utmCampaign"
  | "ref"
  | "device"
  | "browser"
  | "os"
  | "language"
  | "timeZone"
  | "country"
  | "event"
  | "goal"
  | `prop:${string}`;
export type Filter = { dimension: FilterDimension; keys: string[]; op?: FilterOp };
export type FilteredStats = {
  site: string;
  from: number;
  to: number;
  firstDay: number | null;
  partial: boolean;
  total: Count;
  days: DayRow[];
  hours: HourRow[];
  durations: DurationRow[];
  paths: Row[];
  referrers: Row[];
  utmSources: Row[];
  utmMediums: Row[];
  utmCampaigns: Row[];
  refs: Row[];
  devices: Row[];
  browsers: Row[];
  oses: Row[];
  languages: Row[];
  timeZones: Row[];
  countries: Row[];
  events: EventRow[];
  pages: PageRow[];
  exitPages: PageRow[];
};
export type Realtime = { live: number; minutes: MinuteRow[] };
export type SiteInfo = { id: string; origins: string[]; isPublic: boolean; pathPatterns?: string[] };
export type SiteHours = { site: string; hours: HourRow[] };

export type GoalKind = { event: string } | { path: string };
export type Goal = { name: string; kind: GoalKind; currency: string | null };

export type FunnelStep = { event: string } | { path: string };
export type Funnel = { name: string; steps: FunnelStep[] };
export type FunnelStats = { firstDay: number | null; partial: boolean; visitors: number[] };
export type GoalConversions = {
  name: string;
  conversions: number;
  visitors: number;
  currency: string | null;
  revenue: number | null;
  revenueCount: number | null;
};
export type Conversions = { firstDay: number | null; partial: boolean; visitors: number; goals: GoalConversions[] };

export type PropValueRow = { value: string; count: number; visitors: number };
export type PropRows = { name: string; values: PropValueRow[] };
export type EventProps = { firstDay: number | null; partial: boolean; props: PropRows[] };

export type Client = {
  version(): Promise<string>;
  stats(site: string, from: number, to: number): Promise<Stats>;
  filteredStats(site: string, from: number, to: number, filters: Filter[], recut?: boolean): Promise<FilteredStats>;
  conversions(site: string, from: number, to: number, filters: Filter[]): Promise<Conversions>;
  funnel(site: string, name: string, from: number, to: number, filters: Filter[]): Promise<FunnelStats>;
  eventProps(site: string, from: number, to: number, event: string, filters: Filter[]): Promise<EventProps>;
  hourly(site: string, fromHour: number, toHour: number): Promise<HourRow[]>;
  overview(fromHour: number, toHour: number): Promise<SiteHours[]>;
  realtime(site: string): Promise<Realtime>;
  live(site: string): Promise<number>;
  listSites(): Promise<SiteInfo[]>;
  listGoals(site: string): Promise<Goal[]>;
  listFunnels(site: string): Promise<Funnel[]>;
  listPublicSites(): Promise<string[]>;
  addSite(id: string, origins: string[]): Promise<void>;
  removeSite(id: string): Promise<void>;
  setSitePublic(id: string, isPublic: boolean): Promise<void>;
  deleteSiteData(id: string): Promise<void>;
  getOwners(): Promise<string[]>;
  addOwner(principal: string): Promise<void>;
  removeOwner(principal: string): Promise<void>;
};

export type Auth = {
  isAuthenticated(): boolean;
  identity(): Identity | null;
  principal(): string | null;
  login(): Promise<void>;
  logout(): Promise<void>;
};

export type ZoneOffset = { from: number; minutes: number }; // from: Unix seconds
export type SiteTimeZone = { zone: string; offsets: ZoneOffset[]; setAt: number | null; since: number | null }; // setAt: Unix milliseconds, since: day number, null if absent

/** The role that an invite link gives: owner, or viewer of one site. */
export type InviteRole = "owner" | { viewer: string };
/** An open invite. Times are Unix milliseconds. */
export type Invite = { id: number; role: InviteRole; createdBy: string; createdAt: number; expiresAt: number };
/** A new invite. `secret` is the secret of the link: the canister gives it this one time. */
export type NewInvite = { id: number; secret: string; expiresAt: number };
/** `used` is false only when the owner who made the link opens it: the link then stays open. */
export type AcceptedInvite = { role: InviteRole; used: boolean };

/** The client of the dashboard plus the methods only the settings page uses. */
export type FullClient = Client & {
  hasOwner(): Promise<boolean>;
  claimOwner(code: string): Promise<void>;
  printSetupCode(): Promise<void>;
  createInvite(role: InviteRole): Promise<NewInvite>;
  listInvites(): Promise<Invite[]>;
  revokeInvite(id: number): Promise<void>;
  acceptInvite(secret: string): Promise<AcceptedInvite>;
  resources(): Promise<{
    cycles: number;
    stableMemoryBytes: number;
    memoryBytes: number;
    memoryLimitBytes: number | null;
    lowMemory: boolean | null;
  }>;
  setPathPatterns(id: string, patterns: string[]): Promise<void>;
  setGoals(site: string, goals: Goal[]): Promise<void>;
  setFunnels(site: string, funnels: Funnel[]): Promise<void>;
  listViewers(site: string): Promise<string[]>;
  addViewer(site: string, principal: string): Promise<void>;
  removeViewer(site: string, principal: string): Promise<void>;
  siteTimeZone(site: string): Promise<SiteTimeZone>;
  setSiteTimeZone(site: string, zone: string, offsets: ZoneOffset[]): Promise<void>;
};
