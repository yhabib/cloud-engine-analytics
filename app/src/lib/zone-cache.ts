// The last known time zone of each site, kept in the browser (localStorage), so that the site page
// can start its stats queries before the zone query returns.
import type { NoteStorage } from "./notes.ts";
import type { SiteTimeZone } from "./shared.ts";

export function zoneCacheKey(canister: string | null, site: string): string {
  return `analytics.zone.${canister ?? "default"}.${site}`;
}

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const numberOrNull = (v: unknown): v is number | null => v === null || isNumber(v);

export function parseZone(raw: string | null | undefined): SiteTimeZone | null {
  if (typeof raw !== "string") return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (value === null || typeof value !== "object") return null;
  const { zone, offsets, setAt, since } = value as Record<string, unknown>;
  if (typeof zone !== "string" || !Array.isArray(offsets) || offsets.length === 0) return null;
  if (!numberOrNull(setAt) || !numberOrNull(since)) return null;
  const parsed: SiteTimeZone["offsets"] = [];
  for (const o of offsets) {
    if (o === null || typeof o !== "object" || !isNumber(o.from) || !isNumber(o.minutes)) return null;
    parsed.push({ from: o.from, minutes: o.minutes });
  }
  return { zone, offsets: parsed, setAt, since };
}

export function serializeZone(zone: SiteTimeZone): string {
  return JSON.stringify({
    zone: zone.zone,
    offsets: zone.offsets.map((o) => ({ from: o.from, minutes: o.minutes })),
    setAt: zone.setAt,
    since: zone.since,
  });
}

export function sameZone(a: SiteTimeZone, b: SiteTimeZone): boolean {
  return serializeZone(a) === serializeZone(b);
}

export function readZone(storage: NoteStorage | null, key: string): SiteTimeZone | null {
  try {
    return parseZone(storage?.getItem(key));
  } catch {
    return null;
  }
}

export function writeZone(storage: NoteStorage | null, key: string, zone: SiteTimeZone): void {
  try {
    storage?.setItem(key, serializeZone(zone));
  } catch {
    // A full or blocked storage only costs the head start of the next visit.
  }
}
