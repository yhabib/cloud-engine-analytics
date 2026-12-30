export interface ReceiptInput {
  pathname: string;
  /** location.search, with the campaign tags. */
  search: string;
  /** Unix time in ms. */
  now: number;
  referrer: string;
  host: string;
  language: string;
  timeZone: string;
  userAgent: string;
}

export interface Receipt {
  time: string;
  page: string;
  cameFrom: string;
  utm: string;
  refTag: string;
  language: string;
  timeZone: string;
  device: string;
  browser: string;
  system: string;
}

const has = (ua: string, s: string): boolean => ua.includes(s);
const anyOf = (ua: string, xs: string[]): boolean => xs.some((x) => ua.includes(x));

// Same rules as canister/src/UserAgent.mo. Change both together.
function deviceOf(ua: string): string {
  if (ua === "") return "unknown";
  if (anyOf(ua, ["iPad", "Tablet"]) || (has(ua, "Android") && !has(ua, "Mobile"))) return "tablet";
  if (anyOf(ua, ["Mobi", "iPhone", "iPod"])) return "mobile";
  return "desktop";
}

function browserOf(ua: string): string {
  if (anyOf(ua, ["Edg/", "EdgA/", "EdgiOS/"])) return "Edge";
  if (anyOf(ua, ["OPR/", "Opera"])) return "Opera";
  if (has(ua, "SamsungBrowser/")) return "Samsung Internet";
  if (anyOf(ua, ["Firefox/", "FxiOS/"])) return "Firefox";
  if (anyOf(ua, ["Chrome/", "CriOS/"])) return "Chrome";
  if (has(ua, "Safari/") && has(ua, "Version/")) return "Safari";
  return "Other";
}

function osOf(ua: string): string {
  if (has(ua, "Windows")) return "Windows";
  if (anyOf(ua, ["iPhone", "iPad", "iPod"])) return "iOS";
  if (has(ua, "Android")) return "Android";
  if (has(ua, "CrOS")) return "ChromeOS";
  if (anyOf(ua, ["Macintosh", "Mac OS X"])) return "macOS";
  if (has(ua, "Linux")) return "Linux";
  return "Other";
}

function pageOf(pathname: string): string {
  // Like path() in tracker/src/tracker.ts: location.pathname without query and hash.
  const cut = pathname.search(/[?#]/);
  const page = cut === -1 ? pathname : pathname.slice(0, cut);
  return page === "" ? "/" : page;
}

function cameFromOf(referrer: string, host: string): string {
  if (referrer === "") return "(direct)";
  let refHost: string;
  try {
    refHost = new URL(referrer).host;
  } catch {
    return "(direct)";
  }
  if (refHost === "" || refHost.toLowerCase() === host.toLowerCase()) return "(direct)";
  return refHost;
}

// Like the canister: lowercase, 100 characters at most, "(none)" for an empty tag.
const tagOf = (params: URLSearchParams, name: string): string =>
  (params.get(name) ?? "").trim().toLowerCase().slice(0, 100);

const orDash = (s: string): string => s.trim() || "-";

export function receiptOf(input: ReceiptInput): Receipt {
  const ua = input.userAgent;
  const params = new URLSearchParams(input.search);
  const utm = ["utm_source", "utm_medium", "utm_campaign"].map((name) => tagOf(params, name)).filter(Boolean);
  return {
    time: new Date(input.now).toISOString().slice(11, 16),
    page: pageOf(input.pathname),
    cameFrom: cameFromOf(input.referrer, input.host),
    utm: utm.join(" / ") || "(none)",
    refTag: tagOf(params, "ref") || "(none)",
    language: orDash(input.language),
    timeZone: orDash(input.timeZone),
    device: deviceOf(ua),
    browser: browserOf(ua),
    system: osOf(ua),
  };
}

export interface ReceiptDeps extends ReceiptInput {
  root: Pick<Document, "querySelector" | "querySelectorAll">;
  IntersectionObserver?: typeof IntersectionObserver;
  /** navigator.webdriver: an automated browser sees the receipt at once. */
  webdriver?: boolean;
}

export function mount(deps: ReceiptDeps): void {
  const { root } = deps;
  const slip = root.querySelector<HTMLElement>(".land-slip");
  if (!slip) return;

  const r = receiptOf(deps);
  const cells: Array<[string, string]> = [
    ["receipt-time", r.time],
    ["receipt-page", r.page],
    ["receipt-ref", r.cameFrom],
    ["receipt-utm", r.utm],
    ["receipt-reftag", r.refTag],
    ["receipt-lang", r.language],
    ["receipt-tz", r.timeZone],
    ["receipt-device", r.device],
    ["receipt-browser", r.browser],
    ["receipt-os", r.system],
  ];
  for (const [id, value] of cells) {
    const cell = root.querySelector<HTMLElement>(`#${id}`);
    if (cell) cell.textContent = value;
  }

  // landing.css hides the lines of a .land-print slip until it gets land-in, unless motion is reduced.
  const Observer = deps.IntersectionObserver;
  if (!Observer || deps.webdriver) return;
  root.querySelectorAll<HTMLElement>(".land-slip .land-slip-ln").forEach((line, i) => {
    line.style.setProperty("--i", String(i));
  });
  slip.classList.add("land-print");
  const observer = new Observer((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("land-in");
      observer.unobserve(entry.target);
    }
  });
  observer.observe(slip);
}

function read(f: () => string): string {
  try {
    return f();
  } catch {
    return "";
  }
}

if (typeof document !== "undefined") {
  mount({
    root: document,
    pathname: location.pathname,
    search: location.search,
    now: Date.now(),
    host: location.host,
    referrer: document.referrer,
    language: read(() => navigator.language),
    timeZone: read(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
    userAgent: navigator.userAgent,
    webdriver: navigator.webdriver,
    IntersectionObserver: typeof IntersectionObserver === "undefined" ? undefined : IntersectionObserver,
  });
}
