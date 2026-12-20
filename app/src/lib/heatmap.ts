// The last 7 days by hour: UTC hour rows to a grid of site days and site hours. Pure.
import { formatNumber, HOURLY_DAYS, type HourRow, type ZoneOffset } from "./shared.ts";
import { dayHours, offsetMinutesAt } from "./site-zone.ts";

const HOUR_MS = 3600000;
const DAY_MS = 86400000;

/** The number of colour steps, the empty step included. */
export const HEAT_STEPS = 5;

export type HeatCell = { hour: number; visitors: number; step: number; future: boolean; label: string };
export type HeatRow = { day: number; label: string; cells: HeatCell[] };

const dayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
  month: "short",
  day: "numeric",
});

const pad2 = (n: number): string => String(n).padStart(2, "0");

/** "Mon Dec 14" for a site day number. */
export function heatDayLabel(day: number): string {
  return dayFormat.format(new Date(day * DAY_MS)).replace(",", "");
}

/** The UTC hours of the last 7 site days, today included. */
export function heatSpan(offsets: readonly ZoneOffset[], today: number): { fromHour: number; toHour: number } {
  return {
    fromHour: dayHours(offsets, today - (HOURLY_DAYS - 1)).fromHour,
    toHour: dayHours(offsets, today).toHour,
  };
}

/** The colour step of a value: 0 for none, then a square-root scale up to the largest cell. */
export function heatStep(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  return Math.min(HEAT_STEPS - 1, Math.max(1, Math.ceil(Math.sqrt(value / max) * (HEAT_STEPS - 1))));
}

/** 7 rows (oldest first) of 24 cells. An hour that did not start yet is `future`. */
export function heatRows(
  rows: readonly HourRow[],
  offsets: readonly ZoneOffset[],
  today: number,
  nowMs: number,
): HeatRow[] {
  const first = today - (HOURLY_DAYS - 1);
  const grid = Array.from({ length: HOURLY_DAYS }, () => new Array<number>(24).fill(0));
  for (const row of rows) {
    const local = row.hour * HOUR_MS + offsetMinutesAt(offsets, row.hour * HOUR_MS) * 60000;
    const day = Math.floor(local / DAY_MS) - first;
    if (day < 0 || day >= HOURLY_DAYS) continue;
    grid[day][Math.floor((local - Math.floor(local / DAY_MS) * DAY_MS) / HOUR_MS)] += row.visitors;
  }
  const max = Math.max(0, ...grid.flat());
  const nowLocal = nowMs + offsetMinutesAt(offsets, nowMs) * 60000;
  const nowHour = Math.floor(nowLocal / HOUR_MS);
  return grid.map((values, i) => {
    const day = first + i;
    const dayLabel = heatDayLabel(day);
    return {
      day,
      label: dayLabel,
      cells: values.map((visitors, hour) => {
        const future = day * 24 + hour > nowHour;
        const span = `${dayLabel}, ${pad2(hour)}:00 to ${pad2((hour + 1) % 24)}:00`;
        return {
          hour,
          visitors,
          step: future ? 0 : heatStep(visitors, max),
          future,
          label: future
            ? `${span}, not yet`
            : `${span}, ${formatNumber(visitors)} ${visitors === 1 ? "visitor" : "visitors"}`,
        };
      }),
    };
  });
}
