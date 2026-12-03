export type PageView = { path: string; referrer: string | null };

export function collectPageView(
  loc: { pathname: string },
  doc: { referrer: string },
): PageView {
  return {
    path: loc.pathname || "/",
    referrer: doc.referrer || null,
  };
}
