// Site time zone arithmetic over the offset table returned by the canister.
// Pure: no DOM, no Intl time zone database.
import type { HourRow, SiteTimeZone, ZoneOffset } from "./shared.ts";

const HOUR_MS = 3600000;
const DAY_MS = 86400000;

export const UTC_SITE_ZONE: SiteTimeZone = {
  zone: "UTC",
  offsets: [{ from: 0, minutes: 0 }],
  setAt: null,
  since: null,
};

const pad2 = (n: number): string => String(n).padStart(2, "0");

let localDateFormat: Intl.DateTimeFormat | undefined;

/** Offset in minutes of the last entry with from * 1000 <= ms; the first entry before it; 0 if empty. */
export function offsetMinutesAt(offsets: readonly ZoneOffset[], ms: number): number {
  if (!offsets.length) return 0;
  let minutes = offsets[0].minutes;
  for (const o of offsets) {
    if (o.from * 1000 <= ms) minutes = o.minutes;
    else break;
  }
  return minutes;
}

/** Local day number of the instant `ms` in the site zone. */
export function siteDay(offsets: readonly ZoneOffset[], ms: number): number {
  return Math.floor((ms + offsetMinutesAt(offsets, ms) * 60000) / DAY_MS);
}

/** Today's local day number in `zone`. */
export function siteToday(zone: SiteTimeZone, nowMs = Date.now()): number {
  return siteDay(zone.offsets, nowMs);
}

/** First Unix ms whose siteDay is >= `day` (same rule as startOf in canister/src/Zone.mo). */
export function dayStartMs(offsets: readonly ZoneOffset[], day: number): number {
  let best = Infinity;
  for (const o of offsets) {
    for (const c of [day * DAY_MS - o.minutes * 60000, o.from * 1000]) {
      if (c < best && siteDay(offsets, c) >= day) best = c;
    }
  }
  return best < Infinity ? best : day * DAY_MS;
}

/** Inclusive UTC hour span covering local `day`. */
export function dayHours(offsets: readonly ZoneOffset[], day: number): { fromHour: number; toHour: number } {
  const fromHour = Math.floor(dayStartMs(offsets, day) / HOUR_MS);
  const toHour = Math.ceil(dayStartMs(offsets, day + 1) / HOUR_MS) - 1;
  return { fromHour, toHour };
}

/** Local time at UTC `hour * HOUR_MS` as "HH:MM" (24-hour). */
export function localHourLabel(offsets: readonly ZoneOffset[], hour: number): string {
  const ms = hour * HOUR_MS;
  const d = new Date(ms + offsetMinutesAt(offsets, ms) * 60000);
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
}

/** Local date at UTC `hour * HOUR_MS` as en-US short weekday, short month, day, e.g. "Mon, Dec 7". */
export function localHourDate(offsets: readonly ZoneOffset[], hour: number): string {
  localDateFormat ??= new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  const ms = hour * HOUR_MS;
  return localDateFormat.format(new Date(ms + offsetMinutesAt(offsets, ms) * 60000));
}

/** Map filtered_stats local-offset hours (`day * 24 + i`) to UTC hours for `day`. */
export function filteredHoursToUtc(rows: readonly HourRow[], day: number, offsets: readonly ZoneOffset[]): HourRow[] {
  const { fromHour, toHour } = dayHours(offsets, day);
  const byHour = new Map<number, HourRow>();
  for (const r of rows) {
    const i = r.hour - day * 24;
    if (i < 0 || i >= 24) continue;
    const hour = Math.min(fromHour + i, toHour);
    const e = byHour.get(hour);
    if (e) {
      e.views += r.views;
      e.sessions += r.sessions;
      e.visitors += r.visitors;
      e.bounces += r.bounces;
    } else {
      byHour.set(hour, { hour, views: r.views, sessions: r.sessions, visitors: r.visitors, bounces: r.bounces });
    }
  }
  return [...byHour.values()].sort((a, b) => a.hour - b.hour);
}
