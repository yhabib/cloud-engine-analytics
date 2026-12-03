const SITE_ID = /^[a-z0-9-]{1,64}$/;

export function parseRoute(pathname) {
  if (pathname === "/" || pathname === "/index.html") return { name: "home" };
  if (pathname === "/sites" || pathname === "/sites/") return { name: "sites" };
  const m = /^\/sites\/([^/]+)\/?$/.exec(pathname);
  if (m && SITE_ID.test(m[1])) return { name: "site", site: m[1] };
  return { name: "unknown" };
}

export function sitePath(site, { range, metric, canister } = {}) {
  const base = site == null ? "/sites" : `/sites/${site}`;
  const q = new URLSearchParams();
  if (canister) q.set("canister", canister);
  if (range) q.set("range", range);
  if (metric) q.set("metric", metric);
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}
