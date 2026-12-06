// Per-day event counts over a UTC day range [from, to].

export type EventDayPoint = {
  day: number;
  count: number;
  visitors: number;
};

function clean(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function eventTrend(rows: unknown, name: string, from: number, to: number): EventDayPoint[] {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from > to) return [];
  const out: EventDayPoint[] = [];
  for (let day = from; day <= to; day++) {
    out.push({ day, count: 0, visitors: 0 });
  }
  if (!Array.isArray(rows)) return out;
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const r = row as { day?: unknown; name?: unknown; count?: unknown; visitors?: unknown };
    if (r.name !== name) continue;
    const day = Number(r.day);
    if (!Number.isInteger(day) || day < from || day > to) continue;
    const entry = out[day - from];
    entry.count += clean(r.count);
    entry.visitors += clean(r.visitors);
  }
  return out;
}
