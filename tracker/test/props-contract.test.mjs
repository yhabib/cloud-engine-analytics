import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { start } from "../src/tracker.ts";

const fixturePath = fileURLToPath(new URL("../../canister/test/fixtures/props.mo", import.meta.url));
const FIELDS = ["title", "event", "value", "props", "body", "parsed"];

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

function parseProps(spec) {
  const props = {};
  for (const entry of spec.split("|")) {
    const first = entry.indexOf(":");
    const second = entry.indexOf(":", first + 1);
    const name = entry.slice(0, first);
    const type = entry.slice(first + 1, second);
    const text = entry.slice(second + 1);
    props[name] = type === "n" ? Number(text) : type === "b" ? text === "true" : text;
  }
  return props;
}

const examples = parseFixture();

describe("props contract fixture", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("has at least 8 examples with all 6 fields", () => {
    expect(examples.length).toBeGreaterThanOrEqual(8);
    for (const ex of examples) {
      expect(Object.keys(ex).sort(), ex.title).toEqual([...FIELDS].sort());
    }
  });

  for (const ex of examples) {
    it(ex.title, () => {
      const sent = [];
      vi.stubGlobal("navigator", {
        language: "en-US",
      });
      vi.stubGlobal("fetch", (url, init) => {
        sent.push({ url, data: init.body });
        return Promise.resolve(new Response(null, { status: 204 }));
      });
      vi.spyOn(Intl, "DateTimeFormat").mockImplementation(() => ({
        resolvedOptions: () => ({ timeZone: "UTC" }),
      }));
      const win = {
        location: {
          hostname: "example.com",
          pathname: "/",
          search: "",
        },
        document: { referrer: "" },
        history: { pushState() {}, replaceState() {} },
        addEventListener() {},
      };
      const attrs = { "data-site-id": "shop", "data-canister-url": "https://abc.icp0.io" };
      const script = { getAttribute: (name) => attrs[name] ?? null };

      const tracker = start(win, script);
      if (ex.props === "") {
        tracker.track(ex.event, ex.value);
      } else {
        const opts = { props: parseProps(ex.props) };
        if (ex.value !== "") opts.value = ex.value;
        tracker.track(ex.event, opts);
      }

      const beacon = sent[1];
      expect(beacon, "beacon was sent").toBeDefined();
      expect(beacon.url).toBe("https://abc.icp0.io/e?site=shop");
      expect(typeof beacon.data).toBe("string");
      expect(beacon.data).toBe(ex.body);
    });
  }
});
