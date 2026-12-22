import { encodeBody, post, type PropValue, type Revenue } from "./beacon";
import { startEngagement } from "./engagement";
import { groupPath, parsePatterns } from "./paths";

// Set by the build: true in tracker.auto.js only, so tracker.js does not hold this code.
declare const ENGAGEMENT: boolean;

export type TrackProps = Record<string, PropValue>;
export type TrackOptions = { value?: string; props?: TrackProps; revenue?: Revenue };
export type TrackValue = string | TrackOptions;

type Tracker = { track: (name: string, value?: TrackValue) => void };

type Win = {
  location: { hostname: string; pathname: string; search: string; hash?: string };
  history: {
    pushState: (...a: any[]) => void;
    replaceState: (...a: any[]) => void;
  };
  document: {
    referrer: string;
    prerendering?: boolean;
    addEventListener?: (type: string, fn: () => void, opts?: { once?: boolean }) => void;
  };
  addEventListener: (type: string, fn: (e?: { persisted?: boolean }) => void) => void;
  __cea?: Record<string, unknown>;
};

export type Script = { getAttribute(name: string): string | null } | null;

export const none: Tracker = { track() {} };

export function start(win: Win, script: Script): Tracker {
  const a = (n: string) => script?.getAttribute("data-" + n)?.trim();
  const site = a("site-id");
  const url = a("canister-url");
  if (!site || !url) return none;
  try {
    if (localStorage.getItem("cea_ignore") === "true") {
      console.log("cea: ignored (cea_ignore)");
      return none;
    }
  } catch {}
  const { location, history, document: doc } = win;
  if (
    !location.hostname ||
    navigator.webdriver === true ||
    (/^(|(.*\.)?localhost|0\.0\.0\.0|\[?::1]?)$|^127\./.test(location.hostname) && a("allow-localhost") !== "true")
  )
    return none;
  const endpoint = url.replace(/\/+$/, "") + "/e?site=" + encodeURIComponent(site);
  if (!win.__cea) Object.defineProperty(win, "__cea", { value: {} });
  const reg = win.__cea as Record<string, Tracker>;
  if (reg[endpoint]) return reg[endpoint];

  const hashRoutes = a("hash-routes") !== "false";
  const patterns = parsePatterns(script?.getAttribute("data-path-patterns"));
  const path = () => {
    const p = (location.pathname || "/").replace(/\/index\.html$/, "/");
    const route = hashRoutes && /^#(\/[^?#]*)/.exec(location.hash!);
    return route ? p.replace(/\/$/, "") + route[1] : p;
  };
  const tryGet = (f: () => string) => {
    try {
      return f() || "";
    } catch {
      return "";
    }
  };
  const emit = (n: string, v?: TrackValue) => {
    const q = new URLSearchParams(location.search);
    const g = (k: string) => q.get(k) || "";
    const vals = [
      n,
      groupPath(patterns, path()),
      tryGet(() => {
        const o = new URL(doc.referrer).origin;
        return o === "null" ? "" : o;
      }),
      g("utm_source"),
      g("utm_medium"),
      g("utm_campaign"),
      g("ref"),
      tryGet(() => navigator.language),
      tryGet(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
    ];
    post(
      endpoint,
      encodeBody(
        [..."nprumcflz"].map((k, i) => [k, vals[i]]),
        v,
      ),
    );
  };
  let last = "";
  let pending: [string, TrackValue | undefined][] | null = doc.prerendering ? [] : null;
  const view = () => {
    last = path();
    if (ENGAGEMENT) startEngagement(win as unknown as Window, endpoint, groupPath(patterns, last));
    emit("");
  };
  const check = () => {
    if (!pending && path() !== last) view();
  };
  const api: Tracker = {
    track(name, value) {
      if (pending) pending.push([name, value]);
      else emit(name, value);
    },
  };

  reg[endpoint] = api;

  const origPush = history.pushState;
  history.pushState = (...x: any[]) => {
    origPush.apply(history, x);
    check();
  };
  const origReplace = history.replaceState;
  history.replaceState = (...x: any[]) => {
    origReplace.apply(history, x);
    last = path();
  };
  win.addEventListener("popstate", check);
  if (hashRoutes) win.addEventListener("hashchange", check);
  win.addEventListener("pageshow", (e) => {
    if (!pending && e?.persisted) view();
  });
  if (pending) {
    doc.addEventListener?.(
      "prerenderingchange",
      () => {
        if (!pending) return;
        const q = pending;
        pending = null;
        view();
        for (const [n, v] of q) emit(n, v);
      },
      { once: true },
    );
  } else {
    view();
  }
  return api;
}
