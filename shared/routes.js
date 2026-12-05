// @ts-check
const SITE_ID = /^[a-z0-9-]{1,64}$/;

/**
 * @typedef {{ name: "home" } | { name: "sites" } | { name: "site", site: string } | { name: "unknown" }} Route
 */

/**
 * @param {string} pathname
 * @returns {Route}
 */
export function parseRoute(pathname) {
  if (pathname === "/" || pathname === "/index.html") return { name: "home" };
  if (pathname === "/sites" || pathname === "/sites/") return { name: "sites" };
  const m = /^\/sites\/([^/]+)\/?$/.exec(pathname);
  if (m && SITE_ID.test(m[1])) return { name: "site", site: m[1] };
  return { name: "unknown" };
}

/**
 * @param {string | null | undefined} site
 * @param {{ canister?: string, range?: string, from?: string, to?: string, metric?: string, tz?: string, day?: number | null }} [options]
 */
export function sitePath(site, { canister, range, from, to, metric, tz, day } = {}) {
  const base = site == null ? "/sites" : `/sites/${site}`;
  const q = new URLSearchParams();
  if (canister) q.set("canister", canister);
  if (range) q.set("range", range);
  if (range === "custom" && from && to) {
    q.set("from", from);
    q.set("to", to);
  }
  if (metric) q.set("metric", metric);
  if (tz === "utc") q.set("tz", "utc");
  if (day != null) q.set("day", String(day));
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

/**
 * The link of the note view (agreement A5).
 * @param {string} site
 * @param {number} day
 * @param {{ canister?: string }} [options]
 */
export function noteHref(site, day, { canister } = {}) {
  return sitePath(site, { canister, range: "note", day });
}
