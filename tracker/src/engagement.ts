type Page = Pick<Window, "scrollY" | "innerHeight" | "addEventListener"> & {
  document: Pick<Document, "visibilityState" | "hasFocus" | "addEventListener" | "documentElement">;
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
  let bottom = 0;
  const tick = () => {
    const now = performance.now();
    if (since) total += now - since;
    since = doc.visibilityState === "visible" && doc.hasFocus() ? now : 0;
  };
  const scroll = () => {
    bottom = Math.max(bottom, win.scrollY + win.innerHeight);
  };
  const flush = () => {
    tick();
    if (!path || !total) return;
    scroll();
    const body = new URLSearchParams([
      ["n", "engagement"],
      ["p", path],
      ["e", "" + Math.min(3600, Math.round(total / 1000))],
      ["d", "" + Math.min(100, Math.round((100 * bottom) / doc.documentElement.scrollHeight))],
      ["i", "1"],
    ]);
    path = "";
    try {
      navigator.sendBeacon(endpoint, "" + body);
    } catch {}
  };
  doc.addEventListener("visibilitychange", () => (doc.visibilityState === "hidden" ? flush() : tick()));
  win.addEventListener("pagehide", flush);
  win.addEventListener("focus", tick);
  win.addEventListener("blur", tick);
  win.addEventListener("scroll", scroll, { passive: true });
  return (next) => {
    flush();
    path = next;
    total = bottom = 0;
  };
}

const watchers: Record<string, (path: string) => void> = {};

/** Starts a page view, with one watcher for each endpoint. */
export function startEngagement(win: Page, endpoint: string, path: string): void {
  watchers[endpoint] ||= watchEngagement(win, endpoint);
  watchers[endpoint](path);
}
