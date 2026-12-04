export type PageView = { path: string; referrer: string };

export function collectPageView(
  loc: { pathname: string },
  doc: { referrer: string },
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
  return { path: loc.pathname || "/", referrer };
}
