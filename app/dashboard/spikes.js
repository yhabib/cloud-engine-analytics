// Spike detection for the dashboard chart: marks a day bar that is well above the median
// of the same UTC weekday in the stored days, and finds the top source and page of one day.
// Pure module: no dependencies, no DOM. Day numbers are UTC days since the Unix epoch.

export const SPIKE_FACTOR = 2;
export const SPIKE_MIN_GAIN = 5;
export const SPIKE_MIN_SAMPLES = 3;
export const SPIKE_METRICS = ["visitors", "views", "sessions"];

// UTC weekday of a UTC day number: 0 = Sunday ... 6 = Saturday.
export function weekdayOf(day) {
  return ((((day + 4) % 7) + 7) % 7);
}

export function median(values) {
  if (!Array.isArray(values) || values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function findSpikes(baseline, days, metric) {
  const out = new Map();
  if (!SPIKE_METRICS.includes(metric)) return out;
  const rows = Array.isArray(baseline) ? baseline : [];
  const list = Array.isArray(days) ? days : [];
  const byDay = new Map();
  for (const r of rows) if (r && !byDay.has(r.day)) byDay.set(r.day, r);
  for (const d of list) {
    const row = byDay.get(d);
    if (!row) continue;
    const value = Number(row[metric]) || 0;
    const wd = weekdayOf(d);
    const samples = [];
    for (const r of rows) {
      if (r && r.day !== d && weekdayOf(r.day) === wd) samples.push(Number(r[metric]) || 0);
    }
    if (samples.length < SPIKE_MIN_SAMPLES) continue;
    const m = median(samples);
    if (value >= SPIKE_FACTOR * m && value - m >= SPIKE_MIN_GAIN) out.set(d, { value, median: m });
  }
  return out;
}

function topKey(rows) {
  if (!Array.isArray(rows)) return null;
  let best = null;
  for (const r of rows) {
    if (r && (best === null || Number(r.visitors) > Number(best.visitors))) best = r;
  }
  return best ? best.key : null;
}

export function topOfDay(stats) {
  const s = stats || {};
  const src = topKey(s.referrers);
  return {
    source: src === null ? null : src === "" || src === "(none)" ? "Direct" : src,
    page: topKey(s.paths),
  };
}
