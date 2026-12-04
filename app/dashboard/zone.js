// Time zone helpers for hour labels and the note under the chart. Pure: no DOM.

export const ZONES = ["local", "utc"];
export const DEFAULT_ZONE = "local";

const HOUR_MS = 3600000;

function zoneId(zone, opts) {
  return zone === "utc" ? "UTC" : opts && opts.timeZone ? opts.timeZone : undefined;
}

export function zoneName(zone, opts) {
  if (zone === "utc") return "UTC";
  if (opts && opts.timeZone) return opts.timeZone;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "local time";
  } catch {
    return "local time";
  }
}

export function hourLabel(hour, zone, opts) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: zoneId(zone, opts),
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  return fmt.format(new Date(hour * HOUR_MS));
}

export function hourDay(hour, zone, opts) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: zoneId(zone, opts),
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  return fmt.format(new Date(hour * HOUR_MS));
}

export function zoneNote({ kind, zone } = {}, opts) {
  if (kind === "hour") {
    return zone === "utc"
      ? "Hours are in UTC. Totals and lists count the whole UTC day."
      : `Hours are in your time zone (${zoneName("local", opts)}). Totals and lists count the whole UTC day.`;
  }
  if (kind === "day" || kind === "month") return "Days are UTC days, from 00:00 to 24:00 UTC.";
  return null;
}
