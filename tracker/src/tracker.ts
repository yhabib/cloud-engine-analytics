import { readConfig, isLocalhost } from "./config";
import { readUtm } from "./utm";
import { send } from "./beacon";
import type { Beacon } from "./beacon";
import { collectPageView } from "./pageview";
import { groupPath } from "./paths";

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
  if (!config || isLocalhost(win.location.hostname) || navigator.webdriver === true) {
    return { track() {} };
  }
  let started = win.__cea;
  if (!started) {
    started = Object.create(null) as Record<string, Tracker>;
    Object.defineProperty(win, "__cea", { value: started });
  }
  const existing = started[config.endpoint];
  if (existing) return existing;

  const { location, history } = win;
  const make = (n: string, v?: string): Beacon => {
    let z = "";
    try {
      z = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    } catch {}
    let l = "";
    try {
      l = navigator.language || "";
    } catch {}
    const pv = collectPageView(location, win.document, config.hashRoutes);
    const b: Beacon = { n, p: groupPath(config.patterns, pv.path), r: pv.referrer, ...readUtm(location.search), l, z };
    if (n !== "" && typeof v === "string" && v !== "") b.v = v;
    return b;
  };
  const path = () => collectPageView(location, win.document, config.hashRoutes).path;
  let last = "";
  let pending: [string, string | undefined][] | null = win.document.prerendering ? [] : null;
  const view = () => {
    const b = make("");
    last = path();
    send(config.endpoint, b);
  };
  const check = () => {
    if (!pending && path() !== last) view();
  };
  const api: Tracker = {
    track(name, value) {
      if (pending) pending.push([name, value]);
      else send(config.endpoint, make(name, value));
    },
  };
  started[config.endpoint] = api;

  const origPush = history.pushState;
  history.pushState = function (this: unknown, ...a: any[]) {
    origPush.apply(history, a);
    check();
  };
  const origReplace = history.replaceState;
  history.replaceState = function (this: unknown, ...a: any[]) {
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
        for (const [n, v] of q) send(config.endpoint, make(n, v));
      },
      { once: true },
    );
  } else {
    view();
  }
  return api;
}
