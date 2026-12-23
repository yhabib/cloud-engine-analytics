import { describe, expect, it } from "vitest";
import { canisterUrl, hasData, installSnippet, ownerCommand, POLL_MS, RETENTION_DAYS } from "./onboarding.ts";

const AN = "rrkah-fqaaa-aaaaa-aaaaq-cai";
const DASH = "rdmx6-jaaaa-aaaaa-aaadq-cai";

describe("constants", () => {
  it("keep the legacy values", () => {
    expect(RETENTION_DAYS).toBe(396);
    expect(POLL_MS).toBe(5000);
  });
});

describe("ownerCommand", () => {
  it("returns the exact command", () => {
    expect(ownerCommand("abc-cai", "aaaaa-aa")).toBe(
      `icp canister call -n ic abc-cai add_owner '(principal "aaaaa-aa")'`,
    );
  });
});

describe("installSnippet", () => {
  it("returns the exact string", () => {
    expect(installSnippet({ site: "s", canisterId: "c-1", trackerUrl: "https://x.test/tracker.js" })).toBe(
      `<script defer src="https://x.test/tracker.js" data-site-id="s" data-canister-url="https://c-1.icp.net"></script>`,
    );
  });

  it("gives the tag of tracker.auto.js with the picked events", () => {
    const tag = (opts: Pick<Parameters<typeof installSnippet>[0], "auto" | "events">) =>
      installSnippet({ site: "s", canisterId: "c-1", trackerUrl: "https://x.test/tracker.js", ...opts });
    const start = `<script defer src="https://x.test/tracker.auto.js" data-site-id="s" data-canister-url="https://c-1.icp.net"`;
    expect(tag({ auto: true })).toBe(`${start}></script>`);
    expect(tag({ auto: true, events: ["outbound"] })).toBe(`${start} data-auto-events="outbound"></script>`);
    expect(tag({ auto: true, events: ["downloads"] })).toBe(`${start} data-auto-events="downloads"></script>`);
    expect(tag({ auto: true, events: ["downloads", "outbound"] })).toBe(
      `${start} data-auto-events="outbound,downloads"></script>`,
    );
    // tracker.js ignores the attribute, so its tag has none.
    expect(tag({ events: ["outbound"] })).toBe(tag({}));
  });

  it("follows the gateway of the page", () => {
    const s = installSnippet({
      site: "a",
      canisterId: AN,
      trackerUrl: "/t.js",
      location: { protocol: "https:", host: `${DASH}.icp.net` },
    });
    expect(s).toContain(`data-canister-url="https://${AN}.icp.net"`);
  });
});

describe("canisterUrl", () => {
  it("follows a canister-subdomain gateway", () => {
    expect(canisterUrl({ protocol: "http:", host: `${DASH}.localhost:8000` }, AN)).toBe(`http://${AN}.localhost:8000`);
    expect(canisterUrl({ protocol: "https:", host: `${DASH}.icp0.io` }, AN)).toBe(`https://${AN}.icp0.io`);
  });

  it("falls back to icp.net without a usable location", () => {
    const want = `https://${AN}.icp.net`;
    expect(canisterUrl(undefined, AN)).toBe(want);
    expect(canisterUrl(null, AN)).toBe(want);
    expect(canisterUrl({ protocol: "http:", host: "localhost:8000" }, AN)).toBe(want);
    expect(canisterUrl({ protocol: "https:", host: "example.com" }, AN)).toBe(want);
  });
});

describe("hasData", () => {
  it("is true for views, days or events", () => {
    expect(hasData(null)).toBe(false);
    expect(hasData({ total: { views: 0 }, days: [], events: [] })).toBe(false);
    expect(hasData({})).toBe(false);
    expect(hasData({ total: { views: 3 }, days: [], events: [] })).toBe(true);
    expect(hasData({ total: { views: 0 }, days: [{}], events: [] })).toBe(true);
    expect(hasData({ total: { views: 0 }, days: [], events: [{}] })).toBe(true);
  });
});
