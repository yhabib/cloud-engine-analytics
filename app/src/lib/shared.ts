export { createAuth, createClient } from "@cloud-engine-analytics/shared/api.js";
export type { FullClient } from "@cloud-engine-analytics/shared/api.js";
export type {
  Auth,
  Client,
  Count,
  DayRow,
  EventRow,
  HourRow,
  Identity,
  MinuteRow,
  Realtime,
  Row,
  SiteHours,
  SiteInfo,
  Stats,
} from "@cloud-engine-analytics/shared/api-types.js";
export {
  buckets,
  CUSTOM_RANGE,
  dayOfIso,
  DEFAULT_RANGE,
  formatNumber,
  hourBuckets,
  HOURLY_DAYS,
  isoOfDay,
  MAX_CUSTOM_DAYS,
  minuteBuckets,
  NOTE_RANGE,
  NOTE_SPAN,
  noteBuckets,
  noteDays,
  parseDay,
  parseParams,
  rangeDays,
  RANGES,
  seriesKind,
  todayDay,
} from "@cloud-engine-analytics/shared/range.js";
export type { Bucket } from "@cloud-engine-analytics/shared/range.js";
export {
  legacySitesTarget,
  noteHref,
  parseRoute,
  settingsPath,
  sitePath,
} from "@cloud-engine-analytics/shared/routes.js";
export type { Route } from "@cloud-engine-analytics/shared/routes.js";
export { DEFAULT_METRIC, formatMetric, METRICS, metricValue, unitOf } from "@cloud-engine-analytics/shared/metrics.js";
export { indexFromX, stepIndex } from "@cloud-engine-analytics/shared/scrub.js";
export { CANISTER_ID_PATTERN } from "@cloud-engine-analytics/shared/canister-id-pattern.js";
export { mountTheme, nextTheme, readTheme, resolveTheme } from "@cloud-engine-analytics/shared/ui/theme.ts";
export type {
  MediaQueryLike,
  MountedTheme,
  MountThemeOptions,
  Theme,
  ThemeButton,
  ThemeRoot,
} from "@cloud-engine-analytics/shared/ui/theme.ts";
