type Page = Pick<Window, "scrollY" | "innerHeight" | "addEventListener"> & {
  document: Pick<Document, "hidden" | "hasFocus" | "addEventListener" | "documentElement" | "body">;
};

/**
 * Measures the time and the scroll depth of a page view. Returns the function that starts a page view.
 * A page view sends one beacon at most: when the page is hidden or closed, or when the next page view starts.
 * Only the time with the page visible and in focus counts. A page view with no such time sends nothing.
 */
export function watchEngagement(win: Page, endpoint: string): (path: string) => void {
  const doc = win.document;
  let path = "";
  let total = 0;
  let since = 0;
  // The lowest point in the window now, and the lowest one of this page view (0: no scroll yet).
  let view = win.scrollY + win.innerHeight;
  let bottom = 0;
  let height = 0;
  const tick = () => {
    const now = performance.now();
    if (since) total += now - since;
    since = !doc.hidden && doc.hasFocus() ? now : 0;
  };
  const measure = () => {
    height = doc.documentElement.scrollHeight;
  };
  const scroll = () => {
    view = win.scrollY + win.innerHeight;
    bottom = Math.max(bottom, view);
    measure();
  };
  // On a route change the document can already show the next page, so this reads only stored values.
  const flush = () => {
    tick();
    if (!path || !total) return;
    const body = new URLSearchParams([
      ["n", "engagement"],
      ["p", path],
      ["e", "" + Math.min(3600, Math.round(total / 1000))],
      ["d", "" + Math.min(100, Math.round((100 * (bottom || view)) / (height || view)))],
      ["i", "1"],
    ]);
    path = "";
    try {
      navigator.sendBeacon(endpoint, "" + body);
    } catch {}
  };
  const leave = () => {
    scroll();
    flush();
  };
  const observer = new ResizeObserver(measure);
  // The box of `body` also grows with the content when `html` has a fixed height. A router can replace `body`.
  // Each call runs `measure` one time, also for the same element.
  const observe = () => observer.observe(doc.body || doc.documentElement);
  doc.addEventListener("visibilitychange", () => (doc.hidden ? leave() : tick()));
  win.addEventListener("pagehide", leave);
  win.addEventListener("focus", tick);
  win.addEventListener("blur", tick);
  win.addEventListener("scroll", scroll, { passive: true });
  win.addEventListener("resize", scroll);
  return (next) => {
    flush();
    path = next;
    total = bottom = 0;
    observe();
    // The router can show the next page some time after the route change.
    setTimeout(observe, 500);
  };
}

const watchers: Record<string, (path: string) => void> = {};

/** Starts a page view, with one watcher for each endpoint. */
export function startEngagement(win: Page, endpoint: string, path: string): void {
  watchers[endpoint] ||= watchEngagement(win, endpoint);
  watchers[endpoint](path);
}
