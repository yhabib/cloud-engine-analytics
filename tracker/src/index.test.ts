import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function setup(
  opts: {
    hostname?: string;
    script?: { getAttribute(name: string): string | null } | null;
    stubQueue?: [string, string?][];
    prerendering?: boolean;
    ignore?: string;
  } = {},
) {
  const sent: [string, URLSearchParams][] = [];
  const attrs: Record<string, string> = {
    "data-site-id": "s1",
    "data-canister-url": "https://c.icp0.io",
  };
  const currentScript =
    opts.script === undefined ? { getAttribute: (name: string) => attrs[name] ?? null } : opts.script;
  const docListeners: Record<string, () => void> = {};
  const doc = {
    referrer: "",
    currentScript,
    ...(opts.prerendering === undefined ? {} : { prerendering: opts.prerendering }),
    addEventListener: (t: string, fn: () => void) => {
      docListeners[t] = fn;
    },
  };
  const win: any = {
    location: { hostname: opts.hostname ?? "example.com", pathname: "/home", search: "", hash: "" },
    history: { pushState: vi.fn(), replaceState: vi.fn() },
    document: doc,
    addEventListener: vi.fn(),
  };
  if (opts.stubQueue) {
    win.cea = { q: opts.stubQueue, track() {} };
  }
  vi.stubGlobal("window", win);
  if (opts.ignore !== undefined) vi.stubGlobal("localStorage", { getItem: () => opts.ignore });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("navigator", {
    language: "en",
  });
  vi.stubGlobal(
    "fetch",
    (u: string, init: { body: string }) => (
      sent.push([u, new URLSearchParams(init.body)]), Promise.resolve(new Response(null, { status: 204 }))
    ),
  );
  return { sent, win, docListeners };
}

describe("index", () => {
  beforeEach(() => vi.resetModules());
  afterEach(() => vi.unstubAllGlobals());

  it("sets window.cea, sends the page view, then replays queued stub calls in order", async () => {
    const stubTrack = () => {};
    const { sent, win } = setup({
      stubQueue: [
        ["signup", undefined],
        ["wallet_connect", "plug"],
      ],
    });
    win.cea.track = stubTrack;

    await import("./index");

    expect(sent).toHaveLength(3);
    expect(sent[0][0]).toBe("https://c.icp0.io/e?site=s1");
    expect(sent[0][1].get("n")).toBe("");
    expect(sent[0][1].get("p")).toBe("/home");
    expect(sent[1][1].get("n")).toBe("signup");
    expect(sent[1][1].has("v")).toBe(false);
    expect(sent[2][1].get("n")).toBe("wallet_connect");
    expect(sent[2][1].get("v")).toBe("plug");

    expect(win.cea.track).not.toBe(stubTrack);
    expect(win.cea.q).toBeUndefined();
    win.cea.track("later", "ok");
    expect(sent).toHaveLength(4);
    expect(sent[3][1].get("n")).toBe("later");
    expect(sent[3][1].get("v")).toBe("ok");
  });

  it("sets a no-op window.cea.track on localhost and sends nothing", async () => {
    const { sent, win } = setup({
      hostname: "localhost",
      stubQueue: [["signup", undefined]],
    });

    await import("./index");

    expect(typeof win.cea?.track).toBe("function");
    expect(win.cea.q).toBeUndefined();
    win.cea.track("click");
    expect(sent).toHaveLength(0);
  });

  it("sets a no-op window.cea.track with the opt-out and sends nothing", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const { sent, win } = setup({ ignore: "true", stubQueue: [["signup", undefined]] });

    await import("./index");

    expect(typeof win.cea?.track).toBe("function");
    win.cea.track("click");
    expect(sent).toHaveLength(0);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("cea: ignored (cea_ignore)");
    log.mockRestore();
  });

  it("does not throw when document.currentScript is null", async () => {
    const { sent, win } = setup({ script: null });

    await expect(import("./index")).resolves.toBeDefined();
    expect(typeof win.cea?.track).toBe("function");
    expect(() => win.cea.track("click")).not.toThrow();
    expect(sent).toHaveLength(0);
  });

  it("defers queued stub calls until prerenderingchange when prerendering", async () => {
    const { sent, docListeners } = setup({
      prerendering: true,
      stubQueue: [["signup", "hero"]],
    });

    await import("./index");
    expect(sent).toHaveLength(0);

    docListeners.prerenderingchange();
    expect(sent).toHaveLength(2);
    expect(sent[0][1].get("n")).toBe("");
    expect(sent[1][1].get("n")).toBe("signup");
    expect(sent[1][1].get("v")).toBe("hero");
  });
});
