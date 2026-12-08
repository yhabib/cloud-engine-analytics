import { readConfig, isLocalhost } from "./config";
import { readUtm } from "./utm";
import { send } from "./beacon";
import type { Beacon } from "./beacon";
import { collectPageView } from "./pageview";
import { groupPath, isExcluded } from "./paths";

type Tracker = { track: (name: string, value?: string) => void };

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
  __cea?: Record<string, Tracker>;
};

export type Script = { getAttribute(name: string): string | null } | null;

export function start(win: Win, script: Script): Tracker {
  const config = readConfig(script);
  if (!config) return { track() {} };
  try {
    if (localStorage.getItem("cea_ignore") === "true") {
      console.log("cea: ignored (cea_ignore)");
      return { track() {} };
    }
  } catch {}
  const { location, history } = win;
  if (!location.hostname || navigator.webdriver === true || (isLocalhost(location.hostname) && !config.allowLocalhost))
    return { track() {} };
  if (!win.__cea) Object.defineProperty(win, "__cea", { value: {} });
  const existing = win.__cea![config.endpoint];
  if (existing) return existing;

  const emit = (n: string, v?: string) => {
    const pv = collectPageView(location, win.document, config.hashRoutes);
    if (config.exclude.length && isExcluded(config.exclude, pv.path)) return;
    let z = "";
    try {
      z = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    } catch {}
    let l = "";
    try {
      l = navigator.language || "";
    } catch {}
    const b: Beacon = { n, p: groupPath(config.patterns, pv.path), r: pv.referrer, ...readUtm(location.search), l, z };
    if (n && typeof v === "string" && v) b.v = v;
    send(config.endpoint, b);
  };
  const path = () => collectPageView(location, win.document, config.hashRoutes).path;
  let last = "";
  let pending: [string, string | undefined][] | null = win.document.prerendering ? [] : null;
  const view = () => {
    last = path();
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

  win.__cea![config.endpoint] = api;

  const origPush = history.pushState;
  history.pushState = (...a: any[]) => {
    origPush.apply(history, a);
    check();
  };
  const origReplace = history.replaceState;
  history.replaceState = (...a: any[]) => {
    origReplace.apply(history, a);
    last = path();
  };
  win.addEventListener("popstate", check);
  if (config.hashRoutes) win.addEventListener("hashchange", check);
  win.addEventListener("pageshow", (e) => {
    if (!pending && e?.persisted) view();
  });
  if (pending) {
    win.document.addEventListener?.(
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
