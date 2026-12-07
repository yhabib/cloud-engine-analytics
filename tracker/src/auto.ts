type AutoOptions = { outbound: boolean; downloads: boolean };
type Tracker = { track(name: string, value?: string): void };

declare global {
  interface Window {
    __cea?: Record<string, Tracker>;
  }
}

const fileExtension =
  /\.(pdf|csv|txt|rtf|doc|docx|xls|xlsx|ppt|pptx|odt|ods|odp|epub|zip|7z|rar|gz|tgz|bz2|xz|dmg|exe|msi|pkg|deb|rpm|apk|iso|mp3|wav|flac|m4a|ogg|mp4|mov|avi|mkv|webm)$/i;

export function parseAutoEvents(attr: string | null | undefined): AutoOptions {
  const tokens = attr?.toLowerCase().split(/[\s,]+/);
  return { outbound: !!tokens?.includes("outbound"), downloads: !!tokens?.includes("downloads") };
}

export function classifyClick(href: string, pageHost: string, opts: AutoOptions): [name: string, value: string] | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (opts.downloads) {
    const path = url.pathname;
    let file = path.slice(path.lastIndexOf("/") + 1);
    if (fileExtension.test(file)) {
      try {
        file = decodeURIComponent(file);
      } catch {}
      return ["download", [...file].slice(0, 64).join("")];
    }
  }
  return opts.outbound && url.host !== pageHost ? ["outbound", url.host] : null;
}

export function listenAutoEvents(
  doc: Pick<Document, "addEventListener">,
  pageLocation: Pick<Location, "host">,
  tracker: Tracker,
  opts: AutoOptions,
): void {
  if ((!opts.outbound && !opts.downloads) || "__ceaAuto" in tracker) return;
  // The tracker object is shared even when the code is bundled more than once.
  Object.defineProperty(tracker, "__ceaAuto", { value: true });

  const onClick = (event: MouseEvent) => {
    if (event.button !== (event.type === "click" ? 0 : 1)) return;
    const href = (event.target as Element | null)?.closest?.<HTMLAnchorElement>("a")?.href;
    if (typeof href !== "string") return;
    const eventData = classifyClick(href, pageLocation.host, opts);
    if (eventData) tracker.track(...eventData);
  };
  doc.addEventListener("click", onClick, true);
  doc.addEventListener("auxclick", onClick, true);
}
