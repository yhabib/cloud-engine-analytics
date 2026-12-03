import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function setup(hostname = "example.com") {
  const sent: any[] = [];
  const location = { hostname, pathname: "/a", search: "" };
  const history = { pushState: vi.fn(), replaceState: vi.fn() };
  const store: Record<string, string> = {};
  const win = {
    location,
    history,
    document: { referrer: "" },
    screen: { width: 800 },
    sessionStorage: {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => void (store[k] = v),
    },
    addEventListener: vi.fn(),
  };
  vi.stubGlobal("window", win);
  vi.stubGlobal("navigator", {
    sendBeacon: (u: string, d: string) => (sent.push([u, JSON.parse(d)]), true),
  });
  return { sent, win, history };
}

const load = async () => (await import("./package")).init;
const opts = { siteId: "s1", canisterUrl: "https://c.icp0.io" };

describe("init", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it("sends one page view to the canister", async () => {
    const { sent } = setup();
    (await load())(opts);
    expect(sent).toHaveLength(1);
    expect(sent[0][0]).toBe("https://c.icp0.io/e");
    expect(sent[0][1]).toMatchObject({ type: "pageview", site: "s1", path: "/a" });
  });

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
    expect(win.addEventListener).toHaveBeenCalledTimes(1);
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

  it("sends an event beacon from track", async () => {
    const { sent } = setup();
    const { track } = (await load())(opts);
    track("signup", { plan: "pro" });
    expect(sent).toHaveLength(2);
    expect(sent[1][1]).toMatchObject({
      type: "event",
      site: "s1",
      name: "signup",
      props: { plan: "pro" },
    });
  });

  it("is a no-op without a window", async () => {
    vi.stubGlobal("window", undefined);
    const { track } = (await load())(opts);
    expect(() => track("x")).not.toThrow();
  });
});
