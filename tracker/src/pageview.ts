export type PageView = { path: string; referrer: string };

export function collectPageView(
  loc: { pathname: string; hash?: string },
  doc: { referrer: string },
  hashRoutes = false,
): PageView {
  let referrer = "";
  if (doc.referrer) {
    try {
      const origin = new URL(doc.referrer).origin;
      if (origin !== "null") referrer = origin;
    } catch {
      // Invalid referrers are sent as empty.
    }
  }
  const p = loc.pathname || "/";
  const h = loc.hash || "";
  return {
    path: hashRoutes && h.startsWith("#/") ? p.replace(/\/$/, "") + h.slice(1).split(/[?#]/)[0] : p,
    referrer,
  };
}
