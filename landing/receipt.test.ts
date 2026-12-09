import test from "node:test";
import assert from "node:assert/strict";
import { mount, receiptOf, type ReceiptInput } from "./receipt.ts";

const base: ReceiptInput = {
  pathname: "/",
  referrer: "",
  host: "example.com",
  language: "en",
  timeZone: "UTC",
  userAgent: "",
};
const of = (o: Partial<ReceiptInput>) => receiptOf({ ...base, ...o });

test("cameFrom", () => {
  assert.equal(of({ referrer: "https://example.com/docs/" }).cameFrom, "(direct)");
  assert.equal(of({ referrer: "https://EXAMPLE.com/x" }).cameFrom, "(direct)");
  assert.equal(of({ referrer: "" }).cameFrom, "(direct)");
  assert.equal(of({ referrer: "not a url" }).cameFrom, "(direct)");
  assert.equal(of({ referrer: "https://news.ycombinator.com/item?id=1" }).cameFrom, "news.ycombinator.com");
});

test("page", () => {
  assert.equal(of({ pathname: "/docs/?a=1#x" }).page, "/docs/");
  assert.equal(of({ pathname: "/a#b" }).page, "/a");
  assert.equal(of({ pathname: "/a?b" }).page, "/a");
  assert.equal(of({ pathname: "" }).page, "/");
});

test("language and time zone", () => {
  const e = of({ language: " ", timeZone: "" });
  assert.equal(e.language, "-");
  assert.equal(e.timeZone, "-");
  const r = of({ language: "de-CH", timeZone: "Europe/Zurich" });
  assert.equal(r.language, "de-CH");
  assert.equal(r.timeZone, "Europe/Zurich");
});

// Samples and expected results from canister/test/user-agent.test.mo.
const uas: Array<[string, string, string, string, string]> = [
  [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "desktop",
    "Chrome",
    "Windows",
    "chrome win",
  ],
  [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0",
    "desktop",
    "Edge",
    "Windows",
    "edge win",
  ],
  [
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15",
    "desktop",
    "Safari",
    "macOS",
    "safari mac",
  ],
  [
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1",
    "mobile",
    "Safari",
    "iOS",
    "iphone",
  ],
  [
    "Mozilla/5.0 (iPad; CPU OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.6099.119 Mobile/15E148 Safari/604.1",
    "tablet",
    "Chrome",
    "iOS",
    "ipad crios",
  ],
  [
    "Mozilla/5.0 (Linux; Android 13; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36",
    "mobile",
    "Samsung Internet",
    "Android",
    "samsung",
  ],
  [
    "Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0",
    "desktop",
    "Firefox",
    "Linux",
    "firefox linux",
  ],
  [
    "Mozilla/5.0 (Linux; Android 13; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "tablet",
    "Chrome",
    "Android",
    "android tablet",
  ],
  [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 OPR/106.0.0.0",
    "desktop",
    "Opera",
    "Windows",
    "opera",
  ],
  [
    "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "desktop",
    "Chrome",
    "ChromeOS",
    "chromeos",
  ],
  ["", "unknown", "Other", "Other", "empty"],
];
for (const [userAgent, device, browser, system, name] of uas) {
  test(`user agent: ${name}`, () => {
    const r = of({ userAgent });
    assert.deepEqual([r.device, r.browser, r.system], [device, browser, system]);
  });
}

class El {
  classes = new Set<string>();
  props = new Map<string, string>();
  textContent = "";
  classList = {
    add: (c: string) => void this.classes.add(c),
    contains: (c: string) => this.classes.has(c),
  };
  style = { setProperty: (k: string, v: string) => void this.props.set(k, v) };
}

const ids = ["page", "ref", "lang", "tz", "device", "browser", "os"];

function setup(opts: { slip?: boolean; motion?: boolean; io?: boolean } = {}) {
  const slip = new El();
  const html = new El();
  if (opts.motion) html.classes.add("js-motion");
  const cells = new Map(ids.map((i) => [`#receipt-${i}`, new El()]));
  const lines = Array.from({ length: 4 }, () => new El());
  const observed: El[] = [];
  const unobserved: El[] = [];
  let created = 0;
  let callback: ((entries: unknown[]) => void) | undefined;
  class FakeObserver {
    constructor(cb: (entries: unknown[]) => void) {
      created++;
      callback = cb;
    }
    observe(el: El) {
      observed.push(el);
    }
    unobserve(el: El) {
      unobserved.push(el);
    }
  }
  const root = {
    documentElement: html,
    querySelector: (s: string) => (s === ".land-slip" ? (opts.slip === false ? null : slip) : (cells.get(s) ?? null)),
    querySelectorAll: (s: string) => (s === ".land-slip .land-slip-ln" ? lines : []),
  };
  const deps = {
    ...base,
    pathname: "/docs/?a=1",
    referrer: "https://news.ycombinator.com/item?id=1",
    language: "de-CH",
    timeZone: "Europe/Zurich",
    userAgent: uas[0][0],
    root,
    IntersectionObserver: opts.io === false ? undefined : FakeObserver,
  };
  return {
    slip,
    cells,
    lines,
    observed,
    unobserved,
    created: () => created,
    fire: (isIntersecting: boolean) => callback?.([{ isIntersecting, target: slip }]),
    run: () => mount(deps as unknown as Parameters<typeof mount>[0]),
  };
}

test("mount fills the seven cells", () => {
  const s = setup();
  s.run();
  const text = ids.map((i) => s.cells.get(`#receipt-${i}`)!.textContent);
  assert.deepEqual(text, ["/docs/", "news.ycombinator.com", "de-CH", "Europe/Zurich", "desktop", "Chrome", "Windows"]);
});

test("mount does nothing without a slip", () => {
  const s = setup({ slip: false, motion: true });
  s.run();
  assert.ok([...s.cells.values()].every((c) => c.textContent === ""));
  assert.equal(s.created(), 0);
});

test("without js-motion: no delay, no observer, no class", () => {
  const s = setup();
  s.run();
  assert.equal(s.created(), 0);
  assert.equal(s.slip.classes.size, 0);
  assert.ok(s.lines.every((l) => l.props.size === 0));
});

test("with js-motion: delays and land-in once on intersect", () => {
  const s = setup({ motion: true });
  s.run();
  assert.deepEqual(
    s.lines.map((l) => l.props.get("transition-delay")),
    ["0ms", "70ms", "140ms", "210ms"],
  );
  assert.deepEqual(s.observed, [s.slip]);
  s.fire(false);
  assert.ok(!s.slip.classes.has("land-in"));
  s.fire(true);
  assert.ok(s.slip.classes.has("land-in"));
  assert.deepEqual(s.unobserved, [s.slip]);
});

test("with js-motion and no IntersectionObserver: land-in at once", () => {
  const s = setup({ motion: true, io: false });
  s.run();
  assert.ok(s.slip.classes.has("land-in"));
  assert.equal(s.created(), 0);
});
