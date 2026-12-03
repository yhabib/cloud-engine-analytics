import { describe, expect, it, vi } from "vitest";
import { start } from "./tracker";

function setup(opts: { hostname?: string; attrs?: boolean } = {}) {
  const sent: any[] = [];
  const listeners: Record<string, () => void> = {};
  const location = {
    hostname: opts.hostname ?? "example.com",
    pathname: "/a",
    search: "?utm_source=x",
  };
  const origPush = vi.fn((_s: unknown, _t: string, url: string) => {
    location.pathname = url;
  });
  const origReplace = vi.fn((_s: unknown, _t: string, url: string) => {
    location.pathname = url;
  });
  const history = { pushState: origPush, replaceState: origReplace };
  const store: Record<string, string> = {};
  const win: any = {
    location,
    history,
    screen: { width: 800 },
    sessionStorage: {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => void (store[k] = v),
    },
    addEventListener: (t: string, f: () => void) => (listeners[t] = f),
  };
  const fail = (n: string) => () => {
    throw new Error(n + " accessed");
  };
  win.document = { referrer: "https://ref.test/" };
  Object.defineProperty(win.document, "cookie", { get: fail("cookie") });
  Object.defineProperty(win, "localStorage", { get: fail("localStorage") });
  vi.stubGlobal("navigator", {
    sendBeacon: (u: string, d: string) => (sent.push([u, JSON.parse(d)]), true),
  });
  const script =
    opts.attrs === false
      ? null
      : {
          getAttribute: (n: string) =>
            n === "data-site-id" ? "s1" : "https://c.icp0.io//",
        };
  const api = start(win, script);
  return { api, sent, win, location, listeners, history, origPush, origReplace };
}

describe("tracker", () => {
  it("sends a pageview on start", () => {
    const { sent } = setup();
    expect(sent).toHaveLength(1);
    const [url, b] = sent[0];
    expect(url).toBe("https://c.icp0.io/e");
    expect(b).toMatchObject({
      type: "pageview",
      site: "s1",
      path: "/a",
      referrer: "https://ref.test/",
      utm: { source: "x" },
      width: 800,
    });
    expect(b.session).toMatch(/^[0-9a-f]{32}$/);
    expect(typeof b.tz).toBe("string");
    expect(b.name).toBeUndefined();
  });

  it("sends on pushState to a new path only", () => {
    const { sent, win } = setup();
    win.history.pushState(null, "", "/b");
    expect(sent).toHaveLength(2);
    expect(sent[1][1].path).toBe("/b");
    win.history.pushState(null, "", "/b");
    win.history.replaceState(null, "", "/b");
    expect(sent).toHaveLength(2);
  });

  it("calls the original history methods", () => {
    const { win, origPush, origReplace } = setup();
    win.history.pushState(null, "", "/b");
    win.history.replaceState(null, "", "/c");
    expect(origPush).toHaveBeenCalledTimes(1);
    expect(origReplace).toHaveBeenCalledTimes(1);
  });

  it("sends on popstate to a new path", () => {
    const { sent, location, listeners } = setup();
    location.pathname = "/z";
    listeners.popstate();
    expect(sent).toHaveLength(2);
    listeners.popstate();
    expect(sent).toHaveLength(2);
  });

  it("track sends an event", () => {
    const { sent, api } = setup();
    api.track("click", { a: 1 });
    api.track("plain");
    expect(sent[1][1]).toMatchObject({ type: "event", name: "click", props: { a: 1 } });
    expect(sent[2][1].name).toBe("plain");
    expect("props" in sent[2][1]).toBe(false);
  });

  it("does nothing on localhost", () => {
    const { sent, api, history, origPush, listeners } = setup({ hostname: "localhost" });
    api.track("x");
    expect(sent).toHaveLength(0);
    expect(history.pushState).toBe(origPush);
    expect(listeners.popstate).toBeUndefined();
  });

  it("does nothing without config", () => {
    const { sent, api, history, origPush } = setup({ attrs: false });
    api.track("x");
    expect(sent).toHaveLength(0);
    expect(history.pushState).toBe(origPush);
  });
});
