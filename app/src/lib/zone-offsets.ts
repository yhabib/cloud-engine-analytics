// UTC offsets of an IANA time zone, read with Intl only. The canister has no
// time zone database, so the settings page sends it these tables.

/** `from` is a Unix second, `minutes` the offset of local time from UTC. */
export type OffsetEntry = { from: number; minutes: number };

export const TEN_YEARS_MS = 315_576_000_000;
export const FIVE_YEARS_MS = 157_788_000_000;

const MAX_ENTRIES = 48;
const STEP_SECONDS = 24 * 3600;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(zone: string): Intl.DateTimeFormat {
  let f = formatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formatters.set(zone, f);
  }
  return f;
}

/** Offset of `zone` from UTC in whole minutes at the instant `ms`. Throws a RangeError for an unknown zone. */
export function offsetAt(zone: string, ms: number): number {
  const f = formatter(zone);
  const second = Math.floor(ms / 1000) * 1000;
  const v: Record<string, number> = {};
  for (const p of f.formatToParts(second)) {
    if (p.type !== "literal") v[p.type] = Number(p.value);
  }
  const n = (t: string) => v[t] ?? 0;
  const local = Date.UTC(n("year"), n("month") - 1, n("day"), n("hour") % 24, n("minute"), n("second"));
  return Math.round((local - second) / 60000);
}

/** Offset table from one hour before `nowMs` up to ten years later, at most 48 entries. */
export function zoneOffsets(zone: string, nowMs = Date.now()): OffsetEntry[] {
  const start = Math.floor(nowMs / 1000) - 3600;
  const end = start + TEN_YEARS_MS / 1000;
  const at = (s: number) => offsetAt(zone, s * 1000);

  let prevMinutes = at(start);
  const entries: OffsetEntry[] = [{ from: start, minutes: prevMinutes }];
  let prev = start;
  while (prev < end && entries.length < MAX_ENTRIES) {
    const t = Math.min(prev + STEP_SECONDS, end);
    const m = at(t);
    if (m !== prevMinutes) {
      // First second in (prev, t] whose offset differs from prevMinutes.
      let lo = prev;
      let hi = t;
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (at(mid) === prevMinutes) lo = mid;
        else hi = mid;
      }
      if (hi < end) {
        entries.push({ from: hi, minutes: at(hi) });
      }
      prevMinutes = m;
    }
    prev = t;
  }
  return entries;
}

/** "UTC+05:30", "UTC-03:30". */
export function offsetLabel(minutes: number): string {
  const sign = minutes < 0 ? "-" : "+";
  const abs = Math.abs(minutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  return `UTC${sign}${hh}:${mm}`;
}

/** True when a stored table (set at `setAt`, Unix ms) covers less than five more years. */
export function needsRefresh(setAt: number | null, nowMs: number): boolean {
  return setAt !== null && setAt + TEN_YEARS_MS < nowMs + FIVE_YEARS_MS;
}
