import { describe, expect, it, vi } from "vitest";
import { start } from "./tracker";

function setup(
  opts: {
    hostname?: string;
    attrs?: boolean;
    webdriver?: boolean;
    hash?: string;
    pathname?: string;
    hashRoutes?: string;
    patterns?: string;
    search?: string;
  } = {},
) {
  const sent: any[] = [];
  const listeners: Record<string, () => void> = {};
  const location = {
    hostname: opts.hostname ?? "example.com",
    pathname: opts.pathname ?? "/a",
    search: opts.search ?? "?utm_source=x",
    hash: opts.hash ?? "",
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
            n === "data-site-id"
              ? "s1"
              : n === "data-hash-routes"
                ? (opts.hashRoutes ?? null)
                : n === "data-path-patterns"
                  ? (opts.patterns ?? null)
                  : "https://c.icp0.io//",
        };
  const api = start(win, script);
  return { api, sent, win, location, listeners, history, origPush, origReplace };
}

describe("tracker", () => {
  it("sends the grouped path and still sends a page view on a route change", () => {
    const { sent, origPush, history, api } = setup({ pathname: "/proposal/42", patterns: "/proposal/:id" });
    expect(sent[0][1].get("p")).toBe("/proposal/:id");
    history.pushState(null, "", "/proposal/43");
    expect(sent).toHaveLength(2);
    expect(sent[1][1].get("p")).toBe("/proposal/:id");
    api.track("vote");
    expect(sent[2][1].get("p")).toBe("/proposal/:id");
    expect(origPush).toHaveBeenCalled();
  });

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

  it("sends utm_medium, utm_campaign and ref as m, c and f", () => {
    const { sent } = setup({ search: "?utm_source=s&utm_medium=email&utm_campaign=c1&ref=ph&utm_term=t" });
    const b = sent[0][1];
    expect([b.get("u"), b.get("m"), b.get("c"), b.get("f")]).toEqual(["s", "email", "c1", "ph"]);
  });

  it("sends a pageview on start", () => {
    const { sent } = setup();
    expect(sent).toHaveLength(1);
    const [url, b] = sent[0];
    expect(url).toBe("https://c.icp0.io/e?site=s1");
    expect([...b.keys()]).toEqual(["n", "p", "r", "u", "m", "c", "f", "l", "z"]);
    expect(b.get("n")).toBe("");
    expect(b.get("p")).toBe("/a");
    expect(b.get("r")).toBe("https://ref.test");
    expect(b.get("u")).toBe("x");
    expect(b.get("l")).toBe("de-CH");
    expect(typeof b.get("z")).toBe("string");
    for (const k of ["s", "session", "w", "width", "props", "type", "site", "v"]) expect(b.has(k)).toBe(false);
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

  it("sends a page view on a hash change to a route", () => {
    const { sent, location, listeners } = setup();
    location.pathname = "/";
    location.hash = "#/about";
    listeners.hashchange();
    expect(sent).toHaveLength(2);
    expect(sent[1][1].get("p")).toBe("/about");
  });

  it("joins the route to the pathname and drops the query", () => {
    const { sent, location, listeners } = setup({ pathname: "/app/" });
    location.hash = "#/about?token=x";
    listeners.hashchange();
    expect(sent[1][1].get("p")).toBe("/app/about");
    expect(sent[1][1].get("p")).not.toContain("token");
    expect(sent[1][1].toString()).not.toContain("token");
  });

  it("sends one view when popstate and hashchange both fire", () => {
    const { sent, location, listeners } = setup();
    location.hash = "#/about";
    listeners.popstate();
    listeners.hashchange();
    expect(sent).toHaveLength(2);
  });

  it("sends the route on start and in track", () => {
    const { sent, api } = setup({ pathname: "/", hash: "#/about" });
    expect(sent[0][1].get("p")).toBe("/about");
    api.track("x");
    expect(sent[1][1].get("p")).toBe("/about");
  });

  it("sends nothing on a hash change to a plain anchor", () => {
    const { sent, location, listeners } = setup();
    location.hash = "#section";
    listeners.hashchange();
    expect(sent).toHaveLength(1);
  });

  it("ignores the hash with data-hash-routes false", () => {
    const { sent, api, location, listeners } = setup({ pathname: "/", hash: "#/about", hashRoutes: "false" });
    expect(listeners.hashchange).toBeUndefined();
    expect(sent[0][1].get("p")).toBe("/");
    api.track("x");
    expect(sent[1][1].get("p")).toBe("/");
    location.pathname = "/z";
    location.hash = "#/other";
    listeners.popstate();
    expect(sent[2][1].get("p")).toBe("/z");
  });

  it("track sends an event", () => {
    const { sent, api } = setup();
    api.track("click");
    expect(sent[1][1].get("n")).toBe("click");
    expect(sent[1][1].get("p")).toBe("/a");
    expect([...sent[1][1].keys()]).toEqual(["n", "p", "r", "u", "m", "c", "f", "l", "z"]);
  });

  it("track sends v as the last key when given a non-empty value", () => {
    const { sent, api } = setup();
    api.track("wallet_connect", "plug");
    expect([...sent[1][1].keys()]).toEqual(["n", "p", "r", "u", "m", "c", "f", "l", "z", "v"]);
    expect(sent[1][1].get("n")).toBe("wallet_connect");
    expect(sent[1][1].get("v")).toBe("plug");
  });

  it("track omits v when value is empty and does not trim non-empty values", () => {
    const { sent, api } = setup();
    api.track("click", "");
    expect([...sent[1][1].keys()]).toEqual(["n", "p", "r", "u", "m", "c", "f", "l", "z"]);
    expect(sent[1][1].has("v")).toBe(false);
    api.track("click", "  plug  ");
    expect(sent[2][1].get("v")).toBe("  plug  ");
  });

  it("page views never include v", () => {
    const { sent, api, win } = setup();
    expect(sent[0][1].has("v")).toBe(false);
    win.history.pushState(null, "", "/b");
    expect(sent[1][1].has("v")).toBe(false);
    api.track("", "plug");
    expect([...sent[2][1].keys()]).toEqual(["n", "p", "r", "u", "m", "c", "f", "l", "z"]);
    expect(sent[2][1].has("v")).toBe(false);
  });

  it("does nothing on localhost", () => {
    const { sent, api, history, origPush, listeners } = setup({ hostname: "localhost" });
    api.track("x");
    expect(sent).toHaveLength(0);
    expect(history.pushState).toBe(origPush);
    expect(listeners.popstate).toBeUndefined();
    expect(listeners.hashchange).toBeUndefined();
  });

  it("does nothing without config", () => {
    const { sent, api, history, origPush } = setup({ attrs: false });
    api.track("x");
    expect(sent).toHaveLength(0);
    expect(history.pushState).toBe(origPush);
  });
});
