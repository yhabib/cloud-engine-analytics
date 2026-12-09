// When the dashboard reads filtered_stats with recut = true. Pure: no DOM.
import type { SiteTimeZone } from "./shared.ts";
import { olderDaysNote } from "./zone.ts";

/** Raw hits are kept 90 days: today and the 89 days before it. */
export const RAW_HIT_DAYS = 90;

/** True when the range starts before `since` (days in UTC) and inside the raw hits. */
export function wantsRecut(siteZone: SiteTimeZone, from: number, today: number): boolean {
  return olderDaysNote(siteZone, from) !== null && from >= today - (RAW_HIT_DAYS - 1);
}

/** True when the recut result covers the whole range. */
export function keepsRecut(from: number, firstDay: number | null): boolean {
  return firstDay !== null && from >= firstDay;
}
