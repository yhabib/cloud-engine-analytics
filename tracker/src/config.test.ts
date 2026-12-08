import { describe, expect, it } from "vitest";
import { isLocalhost, readConfig } from "./config";
import { isExcluded } from "./paths";

const el = (attrs: Record<string, string>) => ({
  getAttribute: (n: string) => (n in attrs ? attrs[n] : null),
});

describe("readConfig", () => {
  it("returns null for a null script", () => {
    expect(readConfig(null)).toBeNull();
  });

  it("returns null when the site id is missing", () => {
    expect(readConfig(el({ "data-canister-url": "https://a.icp0.io" }))).toBeNull();
  });

  it("returns null when the canister url is missing or empty", () => {
    expect(readConfig(el({ "data-site-id": "s" }))).toBeNull();
    expect(readConfig(el({ "data-site-id": "s", "data-canister-url": "  " }))).toBeNull();
    expect(readConfig(el({ "data-site-id": " ", "data-canister-url": "https://a.icp0.io" }))).toBeNull();
  });

  it("builds the endpoint", () => {
    expect(readConfig(el({ "data-site-id": "s", "data-canister-url": "https://abc.icp0.io" }))).toEqual({
      site: "s",
      endpoint: "https://abc.icp0.io/e?site=s",
      hashRoutes: true,
      allowLocalhost: false,
      patterns: [],
      exclude: [],
    });
  });

  it("reads exclusion rules separated by commas and spaces", () => {
    const config = readConfig(
      el({
        "data-site-id": "s",
        "data-canister-url": "https://a.icp0.io",
        "data-exclude": "/admin/*,/settings /user/*/edit",
      }),
    );
    const rules = config?.exclude ?? [];
    expect(rules).toHaveLength(3);
    for (const path of ["/admin/a", "/settings", "/user/a/edit"]) {
      expect(isExcluded(rules, path)).toBe(true);
    }
  });

  it.each([
    [undefined, true],
    ["false", false],
    [" false ", false],
    ["true", true],
  ])("reads data-hash-routes %j as %j", (v, want) => {
    const attrs: Record<string, string> = { "data-site-id": "s", "data-canister-url": "https://abc.icp0.io" };
    if (v !== undefined) attrs["data-hash-routes"] = v;
    expect(readConfig(el(attrs))?.hashRoutes).toBe(want);
  });

  it.each([
    [undefined, false],
    ["true", true],
    [" true ", true],
    ["false", false],
    ["1", false],
    ["", false],
  ])("reads data-allow-localhost %j as %j", (v, want) => {
    const attrs: Record<string, string> = { "data-site-id": "s", "data-canister-url": "https://abc.icp0.io" };
    if (v !== undefined) attrs["data-allow-localhost"] = v;
    expect(readConfig(el(attrs))?.allowLocalhost).toBe(want);
  });

  it("removes trailing slashes", () => {
    expect(readConfig(el({ "data-site-id": "s", "data-canister-url": "https://abc.icp0.io//" }))?.endpoint).toBe(
      "https://abc.icp0.io/e?site=s",
    );
  });
});

describe("isLocalhost", () => {
  it.each(["", "localhost", "app.localhost", "127.0.0.1", "127.1.2.3", "0.0.0.0", "::1", "[::1]"])("true for %j", (h) =>
    expect(isLocalhost(h)).toBe(true),
  );
  it.each(["example.com", "mylocalhost.com", "localhost.com", "128.0.0.1", "1.127.0.0", "::2"])("false for %j", (h) =>
    expect(isLocalhost(h)).toBe(false),
  );
});

describe("readConfig path patterns", () => {
  const base = { "data-site-id": "s", "data-canister-url": "https://a.icp0.io" };
  it.each([
    [undefined, []],
    ["/a/:id,/b/:id", ["/a/:id", "/b/:id"]],
    ["/a/:id\n/b/:id\r\n /c/:x", ["/a/:id", "/b/:id", "/c/:x"]],
    ["/a/:id /nope /b/:id/ x", ["/a/:id"]],
  ])("reads %j", (attr, want) => {
    const attrs: Record<string, string> = attr === undefined ? base : { ...base, "data-path-patterns": attr };
    expect(readConfig(el(attrs))?.patterns).toEqual(want);
  });
});
