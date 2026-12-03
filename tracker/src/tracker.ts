import { readConfig, isLocalhost } from "./config";
import { getSessionId } from "./session";
import { readUtm } from "./utm";
import { send } from "./beacon";
import type { Beacon, Props } from "./beacon";
import { collectPageView } from "./pageview";

type Win = {
  location: { hostname: string; pathname: string; search: string };
  history: {
    pushState: (...a: any[]) => void;
    replaceState: (...a: any[]) => void;
  };
  document: { referrer: string };
  screen: { width: number };
  sessionStorage: Pick<Storage, "getItem" | "setItem">;
  addEventListener: (type: string, fn: () => void) => void;
};

export type Script = { getAttribute(name: string): string | null } | null;

export function start(
  win: Win,
  script: Script,
): { track: (name: string, props?: Props) => void } {
  const config = readConfig(script);
  if (!config || isLocalhost(win.location.hostname)) {
    return { track() {} };
  }
  const { location, history } = win;
  const make = (type: Beacon["type"]): Beacon => {
    let tz = "";
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {}
    return {
      type,
      site: config.site,
      session: getSessionId(() => win.sessionStorage),
      ...collectPageView(location, win.document),
      utm: readUtm(location.search),
      tz,
      width: win.screen.width,
    };
  };
  let last = "";
  const view = () => {
    last = location.pathname;
    send(config.endpoint, make("pageview"));
  };
  const check = () => {
    if (location.pathname !== last) view();
  };
  for (const m of ["pushState", "replaceState"] as const) {
    const orig = history[m];
    history[m] = function (this: unknown, ...a: any[]) {
      orig.apply(history, a);
      check();
    };
  }
  win.addEventListener("popstate", check);
  view();
  return {
    track(name, props) {
      const b = make("event");
      b.name = name;
      if (props) b.props = props;
      send(config.endpoint, b);
    },
  };
}
