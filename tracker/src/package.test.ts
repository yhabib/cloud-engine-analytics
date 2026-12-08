import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { start } from "./tracker";

function setup(hostname = "example.com", ignore: string | null = null) {
  const sent: any[] = [];
  const location = { hostname, host: hostname, pathname: "/a", search: "" };
  const history = { pushState: vi.fn(), replaceState: vi.fn() };
  const win = {
    location,
    history,
    document: { referrer: "", addEventListener: vi.fn() },
    addEventListener: vi.fn(),
  };
  vi.stubGlobal("window", win);
  const storage = { getItem: vi.fn(() => ignore), setItem: vi.fn(), removeItem: vi.fn(), clear: vi.fn() };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("navigator", {
    language: "en",
  });
  vi.stubGlobal(
    "fetch",
    (u: string, init: { body: string }) => (
      sent.push([u, new URLSearchParams(init.body)]), Promise.resolve(new Response(null, { status: 204 }))
    ),
  );
  return { sent, win, history, storage };
}

const load = async () => (await import("./package")).init;
const opts = { siteId: "s1", canisterUrl: "https://c.icp0.io" };

describe("init", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it("sends one page view to the canister", async () => {
    const { sent, win } = setup();
    (await load())(opts);
    expect(sent).toHaveLength(1);
    expect(win.document.addEventListener).not.toHaveBeenCalled();
    expect(sent[0][0]).toBe("https://c.icp0.io/e?site=s1");
    expect(sent[0][1].get("n")).toBe("");
    expect(sent[0][1].get("p")).toBe("/a");
  });

  it("groups paths with pathPatterns", async () => {
    const { sent, win } = setup();
    win.location.pathname = "/proposal/7";
    (await load())({ ...opts, pathPatterns: ["/proposal/:id", "/u/:p"] });
    expect(sent[0][1].get("p")).toBe("/proposal/:id");
  });

  it.each([{ exclude: undefined }, { exclude: ["/admin/*"] }])(
    "uses $exclude for page views and events",
    async ({ exclude }) => {
      const { sent, win } = setup();
      win.location.pathname = "/admin/users";
      const tracker = (await load())({ ...opts, exclude, autoEvents: ["outbound"] });
      tracker.track("x");
      const [, click] = win.document.addEventListener.mock.calls[0];
      click({ type: "click", button: 0, target: { closest: () => ({ href: "https://docs.example.org/a" }) } });
      expect(sent.map(([, body]) => [body.get("n"), body.get("p")])).toEqual(
        exclude
          ? []
          : [
              ["", "/admin/users"],
              ["x", "/admin/users"],
              ["outbound", "/admin/users"],
            ],
      );
    },
  );

  it("returns the same track on a second call and starts nothing", async () => {
    const { sent, win } = setup();
    const init = await load();
    const push = win.history.pushState;
    const a = init(opts);
    const patched = win.history.pushState;
    const b = init(opts);
    expect(b).toBe(a);
    expect(sent).toHaveLength(1);
    expect(win.history.pushState).toBe(patched);
    expect(patched).not.toBe(push);
    expect(win.addEventListener).toHaveBeenCalledTimes(3);
  });

  it("shares the start-once guard with a script-tag start on the same window", async () => {
    const { sent, win } = setup();
    const fromScript = start(win, {
      getAttribute: (n) =>
        n === "data-site-id" ? opts.siteId : n === "data-canister-url" ? opts.canisterUrl + "/" : null,
    });
    expect(sent).toHaveLength(1);
    const init = await load();
    const fromInit = init(opts);
    expect(fromInit).toBe(fromScript);
    expect(sent).toHaveLength(1);
  });

  it("registers no hashchange listener with hashRoutes false", async () => {
    const { win } = setup();
    (await load())({ ...opts, hashRoutes: false });
    const types = win.addEventListener.mock.calls.map((c: any[]) => c[0]);
    expect(types).toEqual(["popstate", "pageshow"]);
  });

  it("sends nothing for an empty siteId or canisterUrl", async () => {
    const { sent } = setup();
    const init = await load();
    init({ siteId: "", canisterUrl: "https://c.icp0.io" }).track("x");
    expect(sent).toHaveLength(0);
    vi.resetModules();
    const init2 = await load();
    init2({ siteId: "s1", canisterUrl: "" }).track("x");
    expect(sent).toHaveLength(0);
  });

  it("sends nothing on localhost", async () => {
    const { sent } = setup("localhost");
    const t = (await load())(opts);
    t.track("x");
    expect(sent).toHaveLength(0);
  });

  it("sends from localhost with allowLocalhost: true", async () => {
    const { sent } = setup("localhost");
    const t = (await load())({ ...opts, allowLocalhost: true });
    t.track("x");
    expect(sent).toHaveLength(2);
  });

  it("still sends nothing on localhost with allowLocalhost: false", async () => {
    const { sent } = setup("localhost");
    (await load())({ ...opts, allowLocalhost: false });
    expect(sent).toHaveLength(0);
  });

  it("sends nothing when the cea_ignore opt-out is set", async () => {
    const { sent, win, history, storage } = setup("localhost", "true");
    const push = history.pushState;
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const t = (await load())({ ...opts, allowLocalhost: true });
    t.track("x");
    expect(sent).toHaveLength(0);
    expect(win.history.pushState).toBe(push);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("cea: ignored (cea_ignore)");
    expect(storage.setItem).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("sends an event beacon from track", async () => {
    const { sent } = setup();
    const { track } = (await load())(opts);
    track("signup");
    expect(sent).toHaveLength(2);
    expect(sent[1][0]).toBe("https://c.icp0.io/e?site=s1");
    expect(sent[1][1].get("n")).toBe("signup");
    expect(sent[1][1].get("p")).toBe("/a");
    expect(sent[1][1].has("v")).toBe(false);
    track("signup", "x");
    expect(sent).toHaveLength(3);
    expect(sent[2][1].get("n")).toBe("signup");
    expect(sent[2][1].get("v")).toBe("x");
  });

  it("sends opted-in beacons through track once after repeated init", async () => {
    const { sent, win } = setup();
    const init = await load();
    const options: Parameters<typeof init>[0] = { ...opts, autoEvents: ["outbound", "downloads"] };
    init(options);
    init(options);
    expect(win.document.addEventListener).toHaveBeenCalledTimes(2);
    const [, click] = win.document.addEventListener.mock.calls[0];
    for (const href of ["https://docs.example.org/a", "https://example.com/a.pdf"]) {
      click({ type: "click", button: 0, target: { closest: () => ({ href }) } });
    }
    expect(sent.map(([, body]) => [body.get("n"), body.get("v")])).toEqual([
      ["", null],
      ["outbound", "docs.example.org"],
      ["download", "a.pdf"],
    ]);
  });

  it("does not attach or send automatic events when start is disabled", async () => {
    const { sent, win } = setup("localhost");
    const t = (await load())({ ...opts, autoEvents: ["outbound", "downloads"] });
    t.track("x");
    expect(win.document.addEventListener).not.toHaveBeenCalled();
    expect(sent).toHaveLength(0);
  });

  it("is a no-op without a window", async () => {
    vi.stubGlobal("window", undefined);
    const { track } = (await load())(opts);
    expect(() => track("x")).not.toThrow();
    expect(() => track("x", "y")).not.toThrow();
  });
});
