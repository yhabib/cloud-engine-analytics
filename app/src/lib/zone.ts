// Time zone helpers for hour labels and the note under the chart. Pure: no DOM.

export type Zone = "local" | "utc";
export type ZoneOptions = { timeZone?: string };

export const ZONES: readonly Zone[] = ["local", "utc"];
export const DEFAULT_ZONE: Zone = "local";

const HOUR_MS = 3600000;

function zoneId(zone: Zone, opts?: ZoneOptions): string | undefined {
  return zone === "utc" ? "UTC" : opts?.timeZone ? opts.timeZone : undefined;
}

export function zoneName(zone: Zone, opts?: ZoneOptions): string {
  if (zone === "utc") return "UTC";
  if (opts?.timeZone) return opts.timeZone;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "local time";
  } catch {
    return "local time";
  }
}

export function hourLabel(hour: number, zone: Zone, opts?: ZoneOptions): string {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: zoneId(zone, opts),
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return fmt.format(new Date(hour * HOUR_MS));
}

export function hourDay(hour: number, zone: Zone, opts?: ZoneOptions): string {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: zoneId(zone, opts),
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  return fmt.format(new Date(hour * HOUR_MS));
}

export function zoneNote({ kind, zone }: { kind?: string; zone?: Zone } = {}, opts?: ZoneOptions): string | null {
  if (kind === "hour") {
    return zone === "utc"
      ? "Hours are in UTC. Totals and lists count the whole UTC day."
      : `Hours are in your time zone (${zoneName("local", opts)}). Totals and lists count the whole UTC day.`;
  }
  if (kind === "day" || kind === "month") return "Days are UTC days, from 00:00 to 24:00 UTC.";
  return null;
}
