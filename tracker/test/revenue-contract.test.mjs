import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { start } from "../src/tracker.ts";

const fixturePath = fileURLToPath(new URL("../../canister/test/fixtures/revenue.mo", import.meta.url));
const FIELDS = ["title", "event", "value", "amount", "currency", "body", "parsed"];

function parseFixture() {
  const examples = [];
  let current = null;
  for (const line of readFileSync(fixturePath, "utf8").split("\n")) {
    const m = /^\s*(\w+) = "([^"]*)";$/.exec(line);
    if (!m) continue;
    if (m[1] === "title") {
      current = {};
      examples.push(current);
    }
    if (current) current[m[1]] = m[2];
  }
  return examples;
}

// The k.<name> pairs of the body are the props of the example (the fixture has no props field).
function propsOf(body) {
  const props = {};
  for (const [k, v] of new URLSearchParams(body)) if (k.startsWith("k.")) props[k.slice(2)] = v;
  return props;
}

function revenueOf(amount, currency) {
  if (amount === "") return undefined;
  const text = amount.slice(2);
  return { amount: amount[0] === "n" ? Number(text) : text, currency };
}

const examples = parseFixture();

describe("revenue contract fixture", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("has at least 10 examples with all 7 fields", () => {
    expect(examples.length).toBeGreaterThanOrEqual(10);
    for (const ex of examples) {
      expect(Object.keys(ex).sort(), ex.title).toEqual([...FIELDS].sort());
    }
  });

  for (const ex of examples) {
    it(ex.title, () => {
      const sent = [];
      vi.stubGlobal("navigator", { language: "en-US" });
      vi.stubGlobal("fetch", (url, init) => {
        sent.push({ url, data: init.body });
        return Promise.resolve(new Response(null, { status: 204 }));
      });
      vi.spyOn(Intl, "DateTimeFormat").mockImplementation(() => ({
        resolvedOptions: () => ({ timeZone: "UTC" }),
      }));
      const win = {
        location: { hostname: "example.com", pathname: "/", search: "" },
        document: { referrer: "" },
        history: { pushState() {}, replaceState() {} },
        addEventListener() {},
      };
      const attrs = { "data-site-id": "shop", "data-canister-url": "https://abc.icp0.io" };
      const script = { getAttribute: (name) => attrs[name] ?? null };

      const tracker = start(win, script);
      const opts = {};
      if (ex.value !== "") opts.value = ex.value;
      const props = propsOf(ex.body);
      if (Object.keys(props).length) opts.props = props;
      const revenue = revenueOf(ex.amount, ex.currency);
      if (revenue) opts.revenue = revenue;
      tracker.track(ex.event, opts);

      const beacon = sent[1];
      expect(beacon, "beacon was sent").toBeDefined();
      expect(beacon.url).toBe("https://abc.icp0.io/e?site=shop");
      expect(beacon.data).toBe(ex.body);
    });
  }
});
