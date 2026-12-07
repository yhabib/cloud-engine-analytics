import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { start } from "../src/tracker.ts";

const fixturePath = fileURLToPath(new URL("../../canister/test/fixtures/beacons.mo", import.meta.url));
const FIELDS = [
  "title",
  "origin",
  "pathname",
  "search",
  "referrerUrl",
  "browserLanguage",
  "browserTimeZone",
  "event",
  "value",
  "url",
  "body",
  "name",
  "path",
  "referrer",
  "utmSource",
  "utmMedium",
  "utmCampaign",
  "ref",
  "language",
  "timeZone",
];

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

const examples = parseFixture();

describe("beacon contract fixture", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("has at least 5 examples with all 19 fields", () => {
    expect(examples.length).toBeGreaterThanOrEqual(5);
    for (const ex of examples) {
      expect(Object.keys(ex).sort(), ex.title).toEqual([...FIELDS].sort());
    }
  });

  for (const ex of examples) {
    it(ex.title, () => {
      const sent = [];
      vi.stubGlobal("navigator", {
        language: ex.browserLanguage,
      });
      vi.stubGlobal("fetch", (url, init) => {
        sent.push({ url, data: init.body });
        return Promise.resolve(new Response(null, { status: 204 }));
      });
      vi.spyOn(Intl, "DateTimeFormat").mockImplementation(() => ({
        resolvedOptions: () => ({ timeZone: ex.browserTimeZone }),
      }));
      const win = {
        location: {
          hostname: ex.origin.replace("https://", ""),
          pathname: ex.pathname,
          search: ex.search,
        },
        document: { referrer: ex.referrerUrl },
        history: { pushState() {}, replaceState() {} },
        addEventListener() {},
      };
      const attrs = { "data-site-id": "shop", "data-canister-url": "https://abc.icp0.io" };
      const script = { getAttribute: (name) => attrs[name] ?? null };

      const tracker = start(win, script);
      if (ex.event !== "") {
        if (ex.value !== "") tracker.track(ex.event, ex.value);
        else tracker.track(ex.event);
      }

      const beacon = ex.event === "" ? sent[0] : sent[1];
      expect(beacon, "beacon was sent").toBeDefined();
      expect(beacon.url).toBe("https://abc.icp0.io" + ex.url);
      expect(typeof beacon.data).toBe("string");
      expect(beacon.data).toBe(ex.body);
    });
  }
});
