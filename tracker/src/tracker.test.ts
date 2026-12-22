import { afterEach, describe, expect, it, vi } from "vitest";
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
    prerendering?: boolean;
    allowLocalhost?: string;
    ignore?: string | null | "throw";
  } = {},
) {
  const sent: any[] = [];
  const listeners: Record<string, (e?: any) => void> = {};
  const docListeners: Record<string, { fn: () => void; opts?: { once?: boolean } }> = {};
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
    addEventListener: (t: string, f: (e?: any) => void) => (listeners[t] = f),
  };
  const fail = (n: string) => () => {
    throw new Error(n + " accessed");
  };
  win.document = {
    referrer: "https://ref.test/",
    ...(opts.prerendering === undefined ? {} : { prerendering: opts.prerendering }),
    addEventListener: (t: string, fn: () => void, o?: { once?: boolean }) => {
      docListeners[t] = { fn, opts: o };
    },
  };
  Object.defineProperty(win.document, "cookie", { get: fail("cookie") });
  Object.defineProperty(win, "localStorage", { get: fail("localStorage") });
  const storage = {
    getItem: vi.fn((k: string) => {
      if (opts.ignore === "throw") throw new Error("blocked");
      return k === "cea_ignore" ? (opts.ignore ?? null) : null;
    }),
    setItem: vi.fn(),
    removeItem: vi.fn(),
    clear: vi.fn(),
  };
  vi.stubGlobal("localStorage", storage);
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  Object.defineProperty(win, "sessionStorage", { get: fail("sessionStorage") });
  vi.stubGlobal("navigator", {
    language: "de-CH",
    ...(opts.webdriver === undefined ? {} : { webdriver: opts.webdriver }),
  });
  vi.stubGlobal(
    "fetch",
    (u: string, init: { body: string }) => (
      sent.push([u, new URLSearchParams(init.body)]), Promise.resolve(new Response(null, { status: 204 }))
    ),
  );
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
                  : n === "data-allow-localhost"
                    ? (opts.allowLocalhost ?? null)
                    : "https://c.icp0.io//",
        };
  const api = start(win, script);
  return { api, sent, win, location, listeners, docListeners, history, origPush, origReplace, script, storage, log };
}

describe("tracker", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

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

  it("sends nothing on pushState between a folder and its index.html", () => {
    const { sent, history } = setup({ pathname: "/docs/" });
    history.pushState({}, "", "/docs/index.html");
    history.pushState({}, "", "/docs/");
    expect(sent).toHaveLength(1);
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

  it("never sends the secret of an invite link (#invite=...)", () => {
    const secret = "0123456789abcdef0123456789abcdef";
    const { sent, api, location, listeners } = setup({ pathname: "/", hash: `#invite=${secret}` });
    api.track("x");
    location.hash = `#invite=${secret}`;
    listeners.hashchange();
    expect(sent).toHaveLength(2);
    for (const [url, body] of sent) {
      expect(String(url)).not.toContain(secret);
      expect(body.toString()).not.toContain(secret);
      expect(body.get("p")).toBe("/");
    }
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

  it("page views never include v or k. keys", () => {
    const { sent, api, win } = setup();
    expect(sent[0][1].has("v")).toBe(false);
    win.history.pushState(null, "", "/b");
    expect(sent[1][1].has("v")).toBe(false);
    api.track("", "plug");
    expect([...sent[2][1].keys()]).toEqual(["n", "p", "r", "u", "m", "c", "f", "l", "z"]);
    expect(sent[2][1].has("v")).toBe(false);
    api.track("", { value: "plug", props: { plan: "pro" } });
    expect([...sent[3][1].keys()]).toEqual(["n", "p", "r", "u", "m", "c", "f", "l", "z"]);
    expect(sent[3][1].has("v")).toBe(false);
    expect(sent[3][1].has("k.plan")).toBe(false);
  });

  it("track supports the object form with value only, props only, and both", () => {
    const { sent, api } = setup();
    api.track("wallet_connect", { value: "plug" });
    expect([...sent[1][1].keys()]).toEqual(["n", "p", "r", "u", "m", "c", "f", "l", "z", "v"]);
    expect(sent[1][1].get("v")).toBe("plug");

    api.track("signup", { props: { plan: "pro", seats: 3, trial: false } });
    expect([...sent[2][1].keys()]).toEqual([
      "n",
      "p",
      "r",
      "u",
      "m",
      "c",
      "f",
      "l",
      "z",
      "k.plan",
      "k.seats",
      "k.trial",
    ]);
    expect(sent[2][1].has("v")).toBe(false);
    expect(sent[2][1].get("k.plan")).toBe("pro");
    expect(sent[2][1].get("k.seats")).toBe("3");
    expect(sent[2][1].get("k.trial")).toBe("false");

    api.track("wallet_connect", { value: "plug", props: { network: "mainnet", retry: true } });
    expect([...sent[3][1].keys()]).toEqual(["n", "p", "r", "u", "m", "c", "f", "l", "z", "v", "k.network", "k.retry"]);
    expect(sent[3][1].get("v")).toBe("plug");
    expect(sent[3][1].get("k.network")).toBe("mainnet");
    expect(sent[3][1].get("k.retry")).toBe("true");
  });

  it("track sends a and q for revenue after v and before k. pairs", () => {
    const { sent, api } = setup();
    api.track("purchase", {
      value: "x",
      props: { plan: "pro" },
      revenue: { amount: 19.99, currency: "USD" },
    });
    expect([...sent[1][1].keys()]).toEqual(["n", "p", "r", "u", "m", "c", "f", "l", "z", "v", "a", "q", "k.plan"]);
    expect(sent[1][1].get("a")).toBe("19.99");
    expect(sent[1][1].get("q")).toBe("USD");
    api.track("purchase", { revenue: { amount: "5", currency: "eur" } });
    expect(sent[2][1].get("a")).toBe("5");
    expect(sent[2][1].get("q")).toBe("eur");
  });

  it("track sends no a or q for missing or bad revenue", () => {
    const { sent, api } = setup();
    const bad: any[] = [
      undefined,
      "5",
      { amount: NaN, currency: "USD" },
      { amount: Infinity, currency: "USD" },
      { amount: 5, currency: 3 },
    ];
    for (const revenue of bad) api.track("purchase", { revenue });
    api.track("purchase");
    expect(sent.length).toBe(1 + bad.length + 1);
    for (const [, b] of sent.slice(1)) expect(b.has("a") || b.has("q")).toBe(false);
  });

  it("track serializes strings, finite numbers, booleans, and skips unsupported prop values", () => {
    const { sent, api } = setup();
    api.track("check", {
      value: "",
      props: {
        s: "hello world",
        n: 3.5,
        zero: 0,
        b1: true,
        b2: false,
        obj: { nested: 1 } as any,
        nil: null as any,
        undef: undefined as any,
        nan: NaN,
        inf: Infinity,
        ninf: -Infinity,
      },
    });
    const b = sent[1][1];
    expect(b.has("v")).toBe(false);
    expect([...b.keys()]).toEqual([
      "n",
      "p",
      "r",
      "u",
      "m",
      "c",
      "f",
      "l",
      "z",
      "k.s",
      "k.n",
      "k.zero",
      "k.b1",
      "k.b2",
    ]);
    expect(b.get("k.s")).toBe("hello world");
    expect(b.get("k.n")).toBe("3.5");
    expect(b.get("k.zero")).toBe("0");
    expect(b.get("k.b1")).toBe("true");
    expect(b.get("k.b2")).toBe("false");
  });

  it("drops trailing properties when the encoded body exceeds 2048 bytes and keeps earlier ones in order", () => {
    const { sent, api } = setup();
    const props: Record<string, string> = {};
    for (let i = 0; i < 20; i++) props[`p${i}`] = "x".repeat(120);
    api.track("big", { value: "v1", props });
    const body = "" + sent[1][1];
    expect(body.length).toBeLessThanOrEqual(2048);
    expect(sent[1][1].get("v")).toBe("v1");
    const keys = [...sent[1][1].keys()].filter((k) => k.startsWith("k."));
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.length).toBeLessThan(20);
    expect(keys).toEqual(keys.map((_, i) => `k.p${i}`));
    for (const k of keys) expect(sent[1][1].get(k)).toBe("x".repeat(120));

    // When a single property pushes the body over 2048 bytes, all properties are dropped and base body is sent
    api.track("huge", { value: "v2", props: { only: "y".repeat(2100) } });
    expect([...sent[2][1].keys()]).toEqual(["n", "p", "r", "u", "m", "c", "f", "l", "z", "v"]);
    expect(sent[2][1].get("v")).toBe("v2");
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

  it("replaceState sends nothing and updates the remembered path", () => {
    const { sent, win, api } = setup({ pathname: "/a" });
    expect(sent).toHaveLength(1);
    win.history.replaceState(null, "", "/b");
    expect(sent).toHaveLength(1);
    api.track("after_replace");
    expect(sent).toHaveLength(2);
    expect(sent[1][1].get("p")).toBe("/b");
    win.history.pushState(null, "", "/a");
    expect(sent).toHaveLength(3);
    expect(sent[2][1].get("n")).toBe("");
    expect(sent[2][1].get("p")).toBe("/a");
  });

  it("starts once per site ID and canister URL on the same window", () => {
    const { api, sent, win, script } = setup();
    const firstPush = win.history.pushState;
    const second = start(win, script);
    expect(second).toBe(api);
    expect(sent).toHaveLength(1);
    expect(win.history.pushState).toBe(firstPush);
    expect(Object.keys(win)).not.toContain("__cea");
  });

  it("starts a separate tracker for a different site ID", () => {
    const { api, sent, win } = setup();
    const other = start(win, {
      getAttribute: (n) => (n === "data-site-id" ? "s2" : n === "data-canister-url" ? "https://c.icp0.io" : null),
    });
    expect(other).not.toBe(api);
    expect(sent).toHaveLength(2);
    expect(sent[1][0]).toBe("https://c.icp0.io/e?site=s2");
  });

  it("waits for prerenderingchange before sending the first view and queued tracks", () => {
    const { api, sent, docListeners } = setup({ prerendering: true });
    expect(sent).toHaveLength(0);
    expect(docListeners.prerenderingchange?.opts).toEqual({ once: true });
    api.track("early", "v1");
    api.track("early_props", { value: "v2", props: { plan: "pro", trial: false } });
    expect(sent).toHaveLength(0);
    docListeners.prerenderingchange.fn();
    expect(sent).toHaveLength(3);
    expect(sent[0][1].get("n")).toBe("");
    expect(sent[0][1].get("p")).toBe("/a");
    expect(sent[1][1].get("n")).toBe("early");
    expect(sent[1][1].get("v")).toBe("v1");
    expect(sent[2][1].get("n")).toBe("early_props");
    expect(sent[2][1].get("v")).toBe("v2");
    expect(sent[2][1].get("k.plan")).toBe("pro");
    expect(sent[2][1].get("k.trial")).toBe("false");
    // Firing again does nothing
    docListeners.prerenderingchange.fn();
    expect(sent).toHaveLength(3);
  });

  it("sends a page view on pageshow only when persisted is true", () => {
    const { sent, listeners } = setup();
    expect(sent).toHaveLength(1);
    listeners.pageshow({ persisted: false });
    expect(sent).toHaveLength(1);
    listeners.pageshow({ persisted: true });
    expect(sent).toHaveLength(2);
    expect(sent[1][1].get("n")).toBe("");
    expect(sent[1][1].get("p")).toBe("/a");
  });

  describe("opt-out (cea_ignore)", () => {
    it('sends nothing and logs once when the flag is "true"', () => {
      const { api, sent, history, origPush, origReplace, listeners, docListeners, win, log, storage } = setup({
        ignore: "true",
      });
      api.track("x");
      expect(sent).toHaveLength(0);
      expect(history.pushState).toBe(origPush);
      expect(history.replaceState).toBe(origReplace);
      expect(Object.keys(listeners)).toHaveLength(0);
      expect(Object.keys(docListeners)).toHaveLength(0);
      expect(win.__cea).toBeUndefined();
      expect(log).toHaveBeenCalledTimes(1);
      expect(log).toHaveBeenCalledWith("cea: ignored (cea_ignore)");
      expect(storage.getItem).toHaveBeenCalledWith("cea_ignore");
    });

    it.each(["false", null, "1", "TRUE"])("changes nothing for %j", (v) => {
      const { sent, log } = setup({ ignore: v });
      expect(sent).toHaveLength(1);
      expect(log).not.toHaveBeenCalled();
    });

    it("sends normally when getItem throws", () => {
      const { sent, log } = setup({ ignore: "throw" });
      expect(sent).toHaveLength(1);
      expect(log).not.toHaveBeenCalled();
    });

    it("stays silent without a config", () => {
      const { sent, log } = setup({ attrs: false, ignore: "true" });
      expect(sent).toHaveLength(0);
      expect(log).not.toHaveBeenCalled();
    });

    it("never writes to storage", () => {
      for (const ignore of ["true", "false", null, "throw"] as const) {
        const { api, win, storage } = setup({ ignore });
        api.track("x");
        win.history.pushState(null, "", "/b");
        expect(storage.setItem).not.toHaveBeenCalled();
        expect(storage.removeItem).not.toHaveBeenCalled();
        expect(storage.clear).not.toHaveBeenCalled();
      }
    });
  });

  describe("data-allow-localhost", () => {
    it.each(["localhost", "127.0.0.1", "app.localhost", "[::1]"])("sends the page view on %s", (hostname) => {
      const { sent, api } = setup({ hostname, allowLocalhost: "true" });
      expect(sent).toHaveLength(1);
      api.track("x");
      expect(sent).toHaveLength(2);
    });

    it.each([undefined, "false"])("sends nothing on localhost when the attribute is %j", (allowLocalhost) => {
      const { sent } = setup({ hostname: "localhost", allowLocalhost });
      expect(sent).toHaveLength(0);
    });

    it("sends nothing with an empty hostname", () => {
      const { sent, api } = setup({ hostname: "", allowLocalhost: "true" });
      api.track("x");
      expect(sent).toHaveLength(0);
    });

    it("sends nothing when navigator.webdriver is true", () => {
      const { sent } = setup({ hostname: "localhost", allowLocalhost: "true", webdriver: true });
      expect(sent).toHaveLength(0);
    });

    it("sends nothing when the opt-out is set", () => {
      const { sent, log } = setup({ hostname: "localhost", allowLocalhost: "true", ignore: "true" });
      expect(sent).toHaveLength(0);
      expect(log).toHaveBeenCalledTimes(1);
    });
  });
});

describe("tracker inputs", () => {
  afterEach(() => vi.unstubAllGlobals());

  function run(
    attrs: Record<string, string>,
    loc: { hostname?: string; pathname?: string; search?: string; hash?: string } = {},
    referrer = "",
  ) {
    const sent: [string, URLSearchParams][] = [];
    vi.stubGlobal("localStorage", { getItem: () => null });
    vi.stubGlobal("navigator", { language: "en" });
    vi.stubGlobal("fetch", (u: string, init: { body: string }) => {
      sent.push([u, new URLSearchParams(init.body)]);
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    const win: any = {
      location: { hostname: "example.com", pathname: "/a", search: "", hash: "", ...loc },
      history: { pushState() {}, replaceState() {} },
      document: { referrer },
      addEventListener() {},
    };
    const tracker = start(win, { getAttribute: (n) => attrs[n] ?? null });
    return { sent, tracker, win };
  }
  const base = { "data-site-id": "s", "data-canister-url": "https://abc.icp0.io" };

  it("does nothing when the site id or canister url is missing or blank", () => {
    expect(run({ "data-canister-url": "https://a.icp0.io" }).sent).toHaveLength(0);
    expect(run({ "data-site-id": " ", "data-canister-url": "https://a.icp0.io" }).sent).toHaveLength(0);
    expect(run({ "data-site-id": "s" }).sent).toHaveLength(0);
    expect(run({ "data-site-id": "s", "data-canister-url": " " }).sent).toHaveLength(0);
  });

  it("encodes the site id in the endpoint and strips trailing slashes", () => {
    const { sent } = run({ "data-site-id": "a b&c", "data-canister-url": "https://abc.icp0.io//" });
    expect(sent[0][0]).toBe("https://abc.icp0.io/e?site=a%20b%26c");
  });

  it.each(["", "localhost", "app.localhost", "127.0.0.1", "127.1.2.3", "0.0.0.0", "::1", "[::1]"])(
    "treats %j as local",
    (hostname) => {
      expect(run(base, { hostname }).sent).toHaveLength(0);
      expect(run({ ...base, "data-allow-localhost": "true" }, { hostname }).sent).toHaveLength(hostname ? 1 : 0);
    },
  );

  it.each(["example.com", "mylocalhost.com", "localhost.com", "128.0.0.1", "1.127.0.0", "::2"])(
    "does not treat %j as local",
    (hostname) => expect(run(base, { hostname }).sent).toHaveLength(1),
  );

  it.each([
    [undefined, true],
    ["false", false],
    [" false ", false],
    ["true", true],
  ])("reads data-hash-routes %j", (v, on) => {
    const attrs = v === undefined ? base : { ...base, "data-hash-routes": v };
    expect(run(attrs, { pathname: "/", hash: "#/x" }).sent[0][1].get("p")).toBe(on ? "/x" : "/");
  });

  it.each([
    [undefined, false],
    ["true", true],
    [" true ", true],
    ["false", false],
    ["1", false],
    ["", false],
  ])("reads data-allow-localhost %j", (v, on) => {
    const attrs = v === undefined ? base : { ...base, "data-allow-localhost": v };
    expect(run(attrs, { hostname: "localhost" }).sent).toHaveLength(on ? 1 : 0);
  });

  it.each([
    ["/", "#/about", "/about"],
    ["/app/", "#/about", "/app/about"],
    ["/app", "#/about", "/app/about"],
    ["/", "#/about?token=x", "/about"],
    ["/", "#/a#b", "/a"],
    ["/", "#/", "/"],
    ["/app/", "#/", "/app/"],
    ["/index.html", "#/about", "/about"],
    ["/app/index.html", "#/", "/app/"],
    ["/a", "#section", "/a"],
    ["", "", "/"],
  ])("hash routes: %j + %j -> %j", (pathname, hash, path) => {
    expect(run(base, { pathname, hash }).sent[0][1].get("p")).toBe(path);
  });

  it.each([
    ["/index.html", "/"],
    ["/docs/index.html", "/docs/"],
    ["/docs/index.html", "/docs/", "#section"],
    ["/myindex.html", "/myindex.html"],
    ["/index.html/x", "/index.html/x"],
  ])("counts the folder path for index.html: %j -> %j", (pathname, path, hash = "") => {
    expect(run(base, { pathname, hash }).sent[0][1].get("p")).toBe(path);
  });

  it("does not match index.html with a path pattern", () => {
    const { sent } = run({ ...base, "data-path-patterns": "/docs/:page" }, { pathname: "/docs/index.html" });
    expect(sent[0][1].get("p")).toBe("/docs/");
  });

  it("treats a missing hash as empty", () => {
    const { sent } = run(base, { hash: undefined });
    expect(sent[0][1].get("p")).toBe("/a");
  });

  it.each([
    ["https://news.ycombinator.com/item?id=1", "https://news.ycombinator.com"],
    ["https://example.com/", "https://example.com"],
    ["https://user:pw@WWW.Foo.com:81/x?y#z", "https://www.foo.com:81"],
    ["https://foo.com:443/a", "https://foo.com"],
    ["", ""],
    ["not a url", ""],
    ["about:blank", ""],
    ["android-app://com.google.android.gm/", ""],
  ])("normalizes referrer %j to %j", (referrer, origin) => {
    expect(run(base, {}, referrer).sent[0][1].get("r")).toBe(origin);
  });

  it("reads utm values decoded, with empty strings for empty parameters", () => {
    const b = run(base, { search: "utm_source=a+b%26c&utm_medium=x%20y&utm_campaign=&other=1" }).sent[0][1];
    expect([b.get("u"), b.get("m"), b.get("c"), b.get("f")]).toEqual(["a b&c", "x y", "", ""]);
  });

  it("sends keys in the fixed order", () => {
    const b = run(base).sent[0][1];
    expect([...b.keys()].join("")).toBe("nprumcflz");
  });
});
