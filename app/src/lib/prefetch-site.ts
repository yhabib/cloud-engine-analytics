let started = false;

// Gets the start code of the site page into the HTTP cache while the browser is idle, so that the step from the
// sites list to a site waits only for the data. The file names have a hash: the site page itself names them.
export function prefetchSitePage(): void {
  if (started) return;
  started = true;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (connection?.saveData) return;
  const run = async () => {
    try {
      const res = await fetch("/site/");
      if (!res.ok) return;
      const page = new DOMParser().parseFromString(await res.text(), "text/html");
      for (const el of page.querySelectorAll('script[type="module"][src], link[rel="modulepreload"][href]')) {
        const href = el.getAttribute("src") ?? el.getAttribute("href");
        if (!href?.startsWith("/assets/") || document.querySelector(`link[href="${href}"], script[src="${href}"]`))
          continue;
        const link = document.createElement("link");
        link.rel = "prefetch";
        link.as = "script";
        link.crossOrigin = "anonymous";
        link.href = href;
        document.head.append(link);
      }
    } catch {
      // The site page then loads its code itself.
    }
  };
  if (typeof requestIdleCallback === "function") requestIdleCallback(() => void run(), { timeout: 4000 });
  else setTimeout(() => void run(), 2000);
}
