import { afterEach, describe, expect, it, vi } from "vitest";
import { startEngagement, watchEngagement } from "./engagement";

function setup() {
  const sent: [string, string][] = [];
  const on: Record<string, () => void> = {};
  let now = 1000;
  let focused = true;
  let resized = () => {};
  let live = false;
  const observed: unknown[] = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(fn: () => void) {
        resized = fn;
      }
      observe(target: unknown) {
        observed.push(target);
        if (live) resized();
      }
    },
  );
  vi.stubGlobal("performance", { now: () => now });
  vi.stubGlobal("navigator", { sendBeacon: (url: string, body: string) => sent.push([url, body]) > 0 });
  const doc = {
    hidden: false,
    hasFocus: () => focused,
    documentElement: { scrollHeight: 2000 },
    body: {},
    addEventListener: (type: string, fn: () => void) => (on[type] = fn),
  };
  const win = {
    scrollY: 0,
    innerHeight: 500,
    document: doc,
    addEventListener: (type: string, fn: () => void) => (on[type] = fn),
  };
  return {
    win: win as any,
    sent,
    wait: (seconds: number) => (now += seconds * 1000),
    focus(value: boolean) {
      focused = value;
      on[value ? "focus" : "blur"]();
    },
    show(value: boolean) {
      doc.hidden = !value;
      on.visibilitychange();
    },
    scrollTo(y: number) {
      win.scrollY = y;
      on.scroll();
    },
    grow: (height: number) => (doc.documentElement.scrollHeight = height),
    resized: () => resized(),
    // Runs the callback on `observe`, as the browser does.
    measureOnObserve: () => (live = true),
    observed,
    resizeWindow(height: number) {
      win.innerHeight = height;
      on.resize();
    },
    leave: () => on.pagehide(),
  };
}

describe("engagement", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("sends one beacon with the seconds and the deepest scroll when the page is hidden", () => {
    const t = setup();
    watchEngagement(t.win, "https://c.test/e?site=s")("/docs");
    t.wait(8);
    t.scrollTo(300);
    t.scrollTo(0);
    t.wait(4);
    t.show(false);
    t.leave();
    // The body has the form of canister/test/fixtures/engagement.mo.
    expect(t.sent).toEqual([["https://c.test/e?site=s", "n=engagement&p=%2Fdocs&e=12&d=40&i=1"]]);
  });

  it("sends on pagehide alone, and nothing more after the visitor comes back", () => {
    const t = setup();
    watchEngagement(t.win, "e")("/");
    t.wait(3);
    t.leave();
    t.show(true);
    t.wait(60);
    t.show(false);
    t.leave();
    expect(t.sent.map(([, body]) => body)).toEqual(["n=engagement&p=%2F&e=3&d=25&i=1"]);
  });

  it("counts only the time in focus", () => {
    const t = setup();
    watchEngagement(t.win, "e")("/");
    t.wait(2);
    t.focus(false);
    t.wait(100);
    t.focus(true);
    t.wait(5);
    t.leave();
    expect(t.sent[0][1]).toContain("&e=7&");
  });

  it("sends nothing for a page that was never in view, and counts from the first view", () => {
    const t = setup();
    t.win.document.hidden = true;
    watchEngagement(t.win, "e")("/");
    t.wait(50);
    t.leave();
    expect(t.sent).toEqual([]);
    t.show(true);
    t.wait(2);
    t.show(false);
    expect(t.sent.map(([, body]) => body)).toEqual(["n=engagement&p=%2F&e=2&d=25&i=1"]);
  });

  it("ends the page view on the next one and starts again from zero", () => {
    const t = setup();
    const start = watchEngagement(t.win, "e");
    start("/a");
    t.wait(5);
    t.scrollTo(1500);
    start("/b");
    t.scrollTo(0);
    t.wait(1);
    t.leave();
    expect(t.sent.map(([, body]) => body)).toEqual([
      "n=engagement&p=%2Fa&e=5&d=100&i=1",
      "n=engagement&p=%2Fb&e=1&d=25&i=1",
    ]);
  });

  it("does not mix two pages when the router shows the next page before the route change", () => {
    const t = setup();
    const start = watchEngagement(t.win, "e");
    start("/long");
    t.resized();
    t.wait(5);
    t.grow(500);
    start("/short");
    t.resized();
    t.wait(1);
    t.leave();
    expect(t.sent.map(([, body]) => body)).toEqual([
      "n=engagement&p=%2Flong&e=5&d=25&i=1",
      "n=engagement&p=%2Fshort&e=1&d=100&i=1",
    ]);
  });

  it("measures the next page again, also when the router replaces the body", () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const t = setup();
    const start = watchEngagement(t.win, "e");
    start("/long");
    t.measureOnObserve();
    vi.runAllTimers();
    t.wait(2);
    start("/short");
    t.win.document.body = {};
    t.grow(500);
    vi.runAllTimers();
    t.wait(2);
    expect(t.observed[t.observed.length - 1]).toBe(t.win.document.body);
    start("/next");
    vi.useRealTimers();
    expect(t.sent.map(([, body]) => body)).toEqual([
      "n=engagement&p=%2Flong&e=2&d=25&i=1",
      "n=engagement&p=%2Fshort&e=2&d=100&i=1",
    ]);
  });

  it("uses the new window size when the window grows with no scroll", () => {
    const t = setup();
    const start = watchEngagement(t.win, "e");
    start("/a");
    t.resized();
    t.wait(1);
    t.resizeWindow(1500);
    start("/b");
    expect(t.sent[0][1]).toBe("n=engagement&p=%2Fa&e=1&d=75&i=1");
  });

  it("keeps the values in the range that the canister accepts", () => {
    const t = setup();
    watchEngagement(t.win, "e")("/");
    t.wait(9000);
    t.scrollTo(1500);
    t.grow(400);
    t.leave();
    expect(t.sent[0][1]).toBe("n=engagement&p=%2F&e=3600&d=100&i=1");
  });

  it("does not throw without sendBeacon", () => {
    const t = setup();
    vi.stubGlobal("navigator", {});
    watchEngagement(t.win, "e")("/");
    t.wait(1);
    expect(t.leave).not.toThrow();
  });

  it("uses one watcher for each endpoint", () => {
    const t = setup();
    const add = vi.spyOn(t.win, "addEventListener");
    startEngagement(t.win, "one", "/a");
    const calls = add.mock.calls.length;
    t.wait(1);
    startEngagement(t.win, "one", "/b");
    expect(add).toHaveBeenCalledTimes(calls);
    expect(t.sent).toHaveLength(1);
  });
});
