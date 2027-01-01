import type { ChangeStats, Compare, ComparedPeriod } from "../lib/changes.ts";
import type { Funnel, FunnelStats } from "@cloud-engine-analytics/shared/api-types.ts";
import type {
  Conversions,
  Count,
  DayRow,
  DurationRow,
  EngagementRow,
  Filter,
  FilterDimension,
  FullClient,
  HourRow,
  Realtime,
  Row,
  SiteTimeZone,
} from "../lib/shared.ts";

export type PageRow = {
  key: string;
  views: number;
  sessions: number;
  exits: number;
  bounces: number;
};

export type SiteEventRow = {
  name: string;
  count: number;
  visitors: number;
};

export type EventDayRow = {
  day: number;
  name: string;
  count: number;
  visitors: number;
};

export type SiteStats = {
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
  events: SiteEventRow[];
  eventDays: EventDayRow[];
  durations: DurationRow[];
  rejected: number;
  engagement: EngagementRow[];
  pages: PageRow[];
  exitPages: PageRow[];
};

export type Note = { day: number; text: string };

export type SiteStatus = "loading" | "ready" | "waiting" | "error" | "not-found";

export type GoalsState = {
  status: "idle" | "loading" | "ready" | "error";
  error: string;
  data: Conversions | null;
  from: number | null;
};

export type FunnelsState = {
  list: Funnel[] | null;
  listError: string;
  selected: string | null;
  status: "idle" | "loading" | "ready" | "error";
  error: string;
  data: FunnelStats | null;
  from: number | null;
};

export type EventPropsState = {
  event: string | null;
  status: "idle" | "loading" | "ready" | "error";
  error: string;
  data: Awaited<ReturnType<FullClient["eventProps"]>> | null;
  from: number | null;
};

export type SiteState = {
  site: string;
  canister: string | null;
  range: string;
  day: number | null;
  from: number | null;
  to: number | null;
  zone: "local" | "utc";
  view: ChartView;
  siteZone: SiteTimeZone;
  metric: string;
  filters: Filter[];
  filterInfo: { firstDay: number | null; partial: boolean; clipped: boolean } | null;
  status: SiteStatus;
  error: string;
  loading: boolean;
  // The text of a failed load while the last good report stays on screen. Empty if the last load did not fail.
  failed: string;
  stats: SiteStats | null;
  compare: Compare;
  compared: ComparedPeriod | null;
  // The period before exists, but its read failed or its rows are not kept. It is not "no data".
  previousUnread: boolean;
  previous: ChangeStats | null;
  previousRows:
    | { kind: "days"; from: number; to: number; days: DayRow[]; durations?: DurationRow[] }
    | { kind: "hours"; day: number; fromHour: number; hours: HourRow[] }
    | null;
  current: ChangeStats | null;
  hours: HourRow[] | null;
  recut: boolean;
  realtime: Realtime | null;
  baseline: DayRow[] | null;
  live: number | null;
  sites: string[];
  // Undefined: the owner check of this identity has no answer.
  owner: boolean | undefined;
  // If anyone can read the site; null when the page cannot know it.
  isPublic: boolean | null;
  notes: Note[];
  noteError: string;
  goals: GoalsState;
  eventProps: EventPropsState;
  funnels: FunnelsState;
};

/** The chart of the overview panel: the period over time, or the last 7 days by hour. */
export type ChartView = "time" | "hours";

export type SiteActions = {
  selectSite(id: string): void;
  selectRange(id: string): void;
  selectCompare(compare: Compare): void;
  selectCustomRange(from: number, to: number): void;
  selectMetric(id: string): void;
  selectZone(zone: "local" | "utc"): void;
  selectView(view: ChartView): void;
  hourly(fromHour: number, toHour: number): Promise<HourRow[] | null>;
  setFilter(filter: Filter): void;
  removeFilter(dimension: FilterDimension): void;
  clearFilters(): void;
  selectEvent(key: string | null): void;
  selectFunnel(name: string): void;
  retry(): void;
  dayTop(day: number): Promise<{ source: string | null; page: string | null } | null>;
  saveNote(day: number, text: string): Promise<{ error?: string }>;
};
