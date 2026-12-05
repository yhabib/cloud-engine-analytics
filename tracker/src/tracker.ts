import { readConfig, isLocalhost } from "./config";
import { readUtmSource } from "./utm";
import { send } from "./beacon";
import type { Beacon } from "./beacon";
import { collectPageView } from "./pageview";
import { groupPath } from "./paths";

type Win = {
  location: { hostname: string; pathname: string; search: string; hash?: string };
  history: {
    pushState: (...a: any[]) => void;
    replaceState: (...a: any[]) => void;
  };
  document: { referrer: string };
  addEventListener: (type: string, fn: () => void) => void;
};

export type Script = { getAttribute(name: string): string | null } | null;

export function start(
  win: Win,
  script: Script,
): { track: (name: string, value?: string) => void } {
  const config = readConfig(script);
  if (!config || isLocalhost(win.location.hostname) || navigator.webdriver === true) {
    return { track() {} };
  }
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
    const b: Beacon = { n, p: groupPath(config.patterns, pv.path), r: pv.referrer, u: readUtmSource(location.search), l, z };
    if (n !== "" && typeof v === "string" && v !== "") b.v = v;
    return b;
  };
  let last = "";
  const view = () => {
    const b = make("");
    last = collectPageView(location, win.document, config.hashRoutes).path;
    send(config.endpoint, b);
  };
  const check = () => {
    if (collectPageView(location, win.document, config.hashRoutes).path !== last) view();
  };
  for (const m of ["pushState", "replaceState"] as const) {
    const orig = history[m];
    history[m] = function (this: unknown, ...a: any[]) {
      orig.apply(history, a);
      check();
    };
  }
  win.addEventListener("popstate", check);
  if (config.hashRoutes) win.addEventListener("hashchange", check);
  view();
  return {
    track(name, value) {
      send(config.endpoint, make(name, value));
    },
  };
}
