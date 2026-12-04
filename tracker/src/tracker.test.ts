import { describe, expect, it, vi } from "vitest";
import { start } from "./tracker";

function setup(opts: { hostname?: string; attrs?: boolean; webdriver?: boolean } = {}) {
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
  const win: any = {
    location,
    history,
    addEventListener: (t: string, f: () => void) => (listeners[t] = f),
  };
  const fail = (n: string) => () => {
    throw new Error(n + " accessed");
  };
  win.document = { referrer: "https://ref.test/" };
  Object.defineProperty(win.document, "cookie", { get: fail("cookie") });
  Object.defineProperty(win, "localStorage", { get: fail("localStorage") });
  Object.defineProperty(win, "sessionStorage", { get: fail("sessionStorage") });
  vi.stubGlobal("navigator", {
    language: "de-CH",
    ...(opts.webdriver === undefined ? {} : { webdriver: opts.webdriver }),
    sendBeacon: (u: string, d: string) => (sent.push([u, new URLSearchParams(d)]), true),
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
  it("does nothing when navigator.webdriver is true", () => {
    const { api, sent, win, origPush, origReplace, history, listeners } = setup({ webdriver: true });
    api.track("x");
    expect(sent).toHaveLength(0);
    expect(history.pushState).toBe(origPush);
    expect(history.replaceState).toBe(origReplace);
    expect(win.history.pushState).toBe(origPush);
    expect(Object.keys(listeners)).toHaveLength(0);
  });

  it("sends a pageview on start when navigator.webdriver is false", () => {
    const { sent } = setup({ webdriver: false });
    expect(sent).toHaveLength(1);
  });

  it("sends a pageview on start", () => {
    const { sent } = setup();
    expect(sent).toHaveLength(1);
    const [url, b] = sent[0];
    expect(url).toBe("https://c.icp0.io/e?site=s1");
    expect([...b.keys()]).toEqual(["n", "p", "r", "u", "l", "z"]);
    expect(b.get("n")).toBe("");
    expect(b.get("p")).toBe("/a");
    expect(b.get("r")).toBe("https://ref.test/");
    expect(b.get("u")).toBe("x");
    expect(b.get("l")).toBe("de-CH");
    expect(typeof b.get("z")).toBe("string");
    for (const k of ["s", "session", "w", "width", "props", "type", "site"]) expect(b.has(k)).toBe(false);
  });

  it("sends on pushState to a new path only", () => {
    const { sent, win } = setup();
    win.history.pushState(null, "", "/b");
    expect(sent).toHaveLength(2);
    expect(sent[1][1].get("p")).toBe("/b");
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
    api.track("click");
    expect(sent[1][1].get("n")).toBe("click");
    expect(sent[1][1].get("p")).toBe("/a");
    expect([...sent[1][1].keys()]).toEqual(["n", "p", "r", "u", "l", "z"]);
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
