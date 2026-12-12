// Pure logic of the report lists: shares, bar widths, rates, sorts and labels.

export function nextTabIndex(current: number, key: string, count: number): number | null {
  switch (key) {
    case "ArrowRight":
      return (current + 1) % count;
    case "ArrowLeft":
      return (current - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

const num = (v: unknown): number => Number(v) || 0;

export function grouped(v: unknown): string {
  return num(v).toLocaleString("en-US", { maximumFractionDigits: 0 });
}

// Stable sort, largest first; ties keep their order.
export function sortBy<T>(rows: unknown, value: (r: T) => number): T[] {
  return (Array.isArray(rows) ? (rows as T[]) : [])
    .map((r, i) => [r, i] as const)
    .sort((a, b) => value(b[0]) - value(a[0]) || a[1] - b[1])
    .map((p) => p[0]);
}

export const visitorsOf = (r: { visitors?: unknown }): number => num(r.visitors);

export function barWidth(value: number, max: number): number {
  const w = max > 0 ? (100 * value) / max : 0;
  return Math.round(Math.min(100, Math.max(1, w)) * 100) / 100;
}

// Largest remainder method: whole-percent shares that sum to exactly 100
// (all 0 when the list sums to 0). Ties go to the earlier item.
export function shares(values: number[]): number[] {
  const total = values.reduce((a, v) => a + v, 0);
  if (!(total > 0)) return values.map(() => 0);
  const out = values.map((v) => Math.floor((100 * v) / total));
  const order = values.map((v, n) => ({ n, rem: (100 * v) % total })).sort((a, b) => b.rem - a.rem || a.n - b.n);
  let left = 100 - out.reduce((a, v) => a + v, 0);
  for (const { n } of order) {
    if (left <= 0) break;
    out[n] += 1;
    left -= 1;
  }
  return out;
}

const RATE = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 });

// Share of the range's visitors who sent the event; "" when either count is 0 or missing.
export function rateOf(visitors: unknown, total: unknown): string {
  const v = Number(visitors);
  const t = Number(total);
  return v > 0 && t > 0 ? RATE.format(v / t) : "";
}

// Like rateOf, but never above 100%: the two counts can come from different windows.
export function eventRate(visitors: unknown, todayVisitors: unknown): string {
  const v = Number(visitors);
  const t = Number(todayVisitors);
  return v > 0 && t > 0 ? RATE.format(Math.min(1, v / t)) : "";
}

export const isDirect = (key: string): boolean => key === "" || key === "(none)";

export const referrerName = (key: string): string => (isDirect(key) ? "Direct" : key);

// UTM-style rows: "(none)" reads as the fallback text.
export const noneLabel = (key: string, fallback: string): string => (key === "(none)" ? fallback : key);

const DEVICES: Record<string, string> = { desktop: "Desktop", mobile: "Mobile", tablet: "Tablet", unknown: "Unknown" };

export const deviceName = (key: string): string => (Object.hasOwn(DEVICES, key) ? DEVICES[key] : key);

export const eventUnit = (n: number): string => (n === 1 ? "time" : "times");

type Page = { key: string; sessions?: unknown; bounces?: unknown; exits?: unknown };

export function exitRows(rows: unknown): { key: string; value: number }[] {
  return sortBy<Page>(rows, (r) => num(r.exits)).map((r) => ({ key: r.key, value: num(r.exits) }));
}

// Pages where sessions start (sessions > 0), most first, ties by key in code-unit order.
export function entryRows(rows: unknown): { key: string; value: number }[] {
  return (Array.isArray(rows) ? (rows as Page[]) : [])
    .filter((r) => num(r.sessions) > 0)
    .map((r) => ({ key: r.key, value: num(r.sessions) }))
    .sort((a, b) => b.value - a.value || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

// Pages with sessions, most sessions first; the value is the whole-percent bounce rate.
export function bounceRows(rows: unknown): { key: string; value: number }[] {
  const list = (Array.isArray(rows) ? (rows as Page[]) : []).filter((r) => num(r.sessions) > 0);
  return sortBy<Page>(list, (r) => num(r.sessions)).map((r) => ({
    key: r.key,
    value: Math.round((100 * num(r.bounces)) / num(r.sessions)),
  }));
}

export function rejectedText(value: unknown): string {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return "";
  return n === 1
    ? "1 beacon was turned away by the rate limit on these days."
    : `${n.toLocaleString("en-US")} beacons were turned away by the rate limit on these days.`;
}
