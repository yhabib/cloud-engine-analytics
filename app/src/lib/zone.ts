// Time zone helpers for hour labels and the notes under the chart. Pure: no DOM.
// "local" means the time zone of the site (SiteTimeZone), "utc" means UTC.
import { localHourDate, localHourLabel } from "./site-zone.ts";
import type { SiteTimeZone } from "./shared.ts";

export type Zone = "local" | "utc";

export const ZONES: readonly Zone[] = ["local", "utc"];
export const DEFAULT_ZONE: Zone = "local";

const pad2 = (n: number): string => String(n).padStart(2, "0");
const HOUR_MS = 3600000;
const DAY_MS = 86400000;

const utcDate = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const sinceDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export function zoneName(zone: Zone, site: SiteTimeZone): string {
  return zone === "utc" ? "UTC" : site.zone;
}

/** "HH:MM" of the UTC hour number, in the site zone or in UTC. */
export function hourLabel(hour: number, zone: Zone, site: SiteTimeZone): string {
  if (zone === "utc") return `${pad2(((hour % 24) + 24) % 24)}:00`;
  return localHourLabel(site.offsets, hour);
}

/** "Mon, Dec 7" of the UTC hour number, in the site zone or in UTC. */
export function hourDay(hour: number, zone: Zone, site: SiteTimeZone): string {
  return zone === "utc" ? utcDate.format(new Date(hour * HOUR_MS)) : localHourDate(site.offsets, hour);
}

export function zoneNote(
  { kind, zone }: { kind?: string | null; zone?: Zone } = {},
  site: SiteTimeZone,
): string | null {
  if (kind === "hour") {
    return zone === "utc" ? `Hours are in UTC. Days are in ${site.zone}.` : `Hours and days are in ${site.zone}.`;
  }
  if (kind === "day" || kind === "month") return `Days are in ${site.zone}.`;
  return null;
}

/** "Days before <date> are in UTC." when the shown range starts before the site's since day. */
export function olderDaysNote(site: SiteTimeZone, from: number | null | undefined): string | null {
  if (site.since === null || from === null || from === undefined) return null;
  if (site.offsets.every((o) => o.minutes === 0)) return null;
  if (from >= site.since) return null;
  return `Days before ${sinceDate.format(new Date(site.since * DAY_MS))} are in UTC.`;
}
