// @ts-check
const SITE_ID = /^[a-z0-9-]{1,64}$/;

/**
 * @typedef {{ name: "sites" } | { name: "site", site: string } | { name: "legacy", to: string } | { name: "unknown" }} Route
 */

/** @param {string | null | undefined} v */
const validId = (v) => (v != null && SITE_ID.test(v) ? v : null);

/**
 * Where an old `/sites...` address goes.
 * @param {string} pathname
 * @param {string} search
 * @returns {string}
 */
export function legacySitesTarget(pathname, search) {
  const q = new URLSearchParams(search);
  const m = /^\/sites\/([^/]+)\/?$/.exec(pathname);
  const site = (m && validId(m[1])) || validId(q.get("id")) || validId(q.get("site"));
  q.delete("id");
  q.delete("site");
  const rest = q.toString();
  if (site) return `/site/?id=${site}${rest ? `&${rest}` : ""}`;
  return rest ? `/?${rest}` : "/";
}

/**
 * @param {string} pathname
 * @param {string} [search]
 * @returns {Route}
 */
export function parseRoute(pathname, search = "") {
  if (pathname === "/" || pathname === "/index.html") return { name: "sites" };
  if (pathname === "/site" || pathname === "/site/" || pathname === "/site/index.html") {
    const id = validId(new URLSearchParams(search).get("id"));
    return id ? { name: "site", site: id } : { name: "unknown" };
  }
  if (
    pathname === "/sites" ||
    pathname === "/sites/" ||
    pathname === "/sites/index.html" ||
    /^\/sites\/[^/]+\/?$/.test(pathname)
  ) {
    return { name: "legacy", to: legacySitesTarget(pathname, search) };
  }
  return { name: "unknown" };
}

/**
 * @param {string | null | undefined} site
 * @param {{ canister?: string, range?: string, from?: string, to?: string, metric?: string, tz?: string, day?: number | null }} [options]
 */
export function sitePath(site, { canister, range, from, to, metric, tz, day } = {}) {
  const base = site == null ? "/" : "/site/";
  const q = new URLSearchParams();
  if (site != null) q.set("id", site);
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

/** @param {string | null | undefined} canister */
export function settingsPath(canister) {
  return canister ? `/settings/?canister=${encodeURIComponent(canister)}` : "/settings/";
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
