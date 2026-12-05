// The "what changed" sentence of the site page. Pure: no DOM, no network.
import { html } from "@cloud-engine-analytics/shared/ui/html.ts";
import { countries } from "./countries.js";

const NAMES = { visitors: "Visitors", views: "Page views", sessions: "Sessions" };
const UNITS = {
  visitors: ["visitors", "visitor"],
  views: ["page views", "page view"],
  sessions: ["sessions", "session"],
};
const DEVICES = { desktop: "Desktop", mobile: "Mobile", tablet: "Tablet", unknown: "Unknown" };
const MINUS = "−";

const num = (n) => Number(n).toLocaleString("en-US");
const val = (row, m) => Number(row && row[m]) || 0;

const DIMENSIONS = [
  { rows: (s) => s.referrers, label: (r) => (r.key === "" || r.key === "(none)" ? "Direct" : r.key) },
  { rows: (s) => s.paths, label: (r) => r.key },
  { rows: (s) => s.utmSources, skip: (r) => r.key === "(none)", label: (r) => r.key },
  { rows: (s) => countries(s.timeZones), label: (r) => r.name },
  { rows: (s) => s.devices, label: (r) => (Object.hasOwn(DEVICES, r.key) ? DEVICES[r.key] : r.key) },
  { rows: (s) => s.browsers, label: (r) => r.key },
  { rows: (s) => s.oses, label: (r) => r.key },
];

function best(dim, stats, previous, m, sign) {
  const cur = (dim.rows(stats) || []).filter((r) => !(dim.skip && dim.skip(r)));
  const prev = (dim.rows(previous) || []).filter((r) => !(dim.skip && dim.skip(r)));
  const keys = new Map(); // key -> { cur, prev, row } in first-seen order
  for (const r of cur) if (!keys.has(r.key)) keys.set(r.key, { cur: r, row: r });
  for (const r of prev) {
    const e = keys.get(r.key);
    if (e) e.prev = r;
    else keys.set(r.key, { prev: r, row: r });
  }
  let top = null;
  for (const e of keys.values()) {
    const delta = val(e.cur, m) - val(e.prev, m);
    if (Math.sign(delta) !== sign || Math.abs(delta) < 1) continue;
    if (!top || Math.abs(delta) > Math.abs(top.delta)) top = { delta, label: dim.label(e.row) };
  }
  return top;
}

export function changeHtml({ stats, previous, metric, rangeId } = {}) {
  if (rangeId === "realtime" || !stats || !previous) return html``;
  const m = metric === "views" || metric === "sessions" ? metric : "visitors";
  const base = val(previous.total, m);
  if (!base) return html``;
  const cur = val(stats.total, m);
  const pct = Math.round((100 * (cur - base)) / base);
  const name = NAMES[m];
  if (pct === 0) return html`${name} are about the same as in the previous period.`;
  const lead = html`${name} are ${pct > 0 ? "up" : "down"} ${num(Math.abs(pct))}%.`;

  const sign = Math.sign(cur - base);
  const found = [];
  DIMENSIONS.forEach((dim, i) => {
    const b = best(dim, stats, previous, m, sign);
    if (b) found.push({ ...b, i });
  });
  found.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.i - b.i);
  const top = found.slice(0, 2).map((f) => {
    const n = Math.abs(f.delta);
    const amount = `${f.delta > 0 ? "+" : MINUS}${num(n)} ${UNITS[m][n === 1 ? 1 : 0]}`;
    return {
      key: html`<span class="say-change-key">${f.label}</span>`,
      amount: html`<span class="say-change-num">${amount}</span>`,
    };
  });
  if (top.length === 1) return html`${lead} Most of it comes from ${top[0].key} (${top[0].amount}).`;
  if (top.length === 2) return html`${lead} Most of it comes from ${top[0].key} (${top[0].amount}) and ${top[1].key}.`;
  return lead;
}
