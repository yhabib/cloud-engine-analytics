import { describe, expect, it } from "vitest";
import fixture from "./fixtures/filter-links.json";
import { filterLabel, filterParams, readFilters, removeFilter, setFilter, withFilters } from "./filters.ts";
import type { Filter } from "./shared.ts";

const f = (dimension: Filter["dimension"], ...keys: string[]): Filter => ({ dimension, keys });

describe("filter links fixture", () => {
  for (const [i, c] of (fixture.canonical as { filters: Filter[]; search: string }[]).entries()) {
    it(`canonical ${i}`, () => {
      expect(filterParams(c.filters)).toBe(c.search);
      expect(readFilters(c.search)).toEqual(c.filters);
    });
  }
  for (const [i, c] of (fixture.read as { filters: Filter[]; search: string }[]).entries()) {
    it(`read ${i}`, () => {
      expect(readFilters(c.search)).toEqual(c.filters);
    });
  }
  it("covers all 13 dimensions", () => {
    expect(Math.max(...fixture.canonical.map((c) => c.filters.length))).toBe(13);
  });
});

describe("withFilters", () => {
  it("appends with ? or &", () => {
    expect(withFilters("/site/", [f("path", "/a")])).toBe("/site/?f.path=%2Fa");
    expect(withFilters("/site/?id=x", [f("path", "/a")])).toBe("/site/?id=x&f.path=%2Fa");
  });
  it("keeps the path for no filter", () => {
    expect(withFilters("/site/?id=x", [])).toBe("/site/?id=x");
  });
});

describe("setFilter", () => {
  it("replaces a dimension", () => {
    expect(setFilter([f("path", "/a")], f("path", "/b"))).toEqual([f("path", "/b")]);
  });
  it("adds in canonical order", () => {
    expect(setFilter([f("os", "Linux")], f("path", "/a"))).toEqual([f("path", "/a"), f("os", "Linux")]);
  });
  it("dedupes and caps keys at 64", () => {
    expect(setFilter([], f("path", "a", "a", "b"))).toEqual([f("path", "a", "b")]);
    const keys = Array.from({ length: 70 }, (_, i) => `k${i}`);
    expect(setFilter([], f("path", ...keys))[0].keys).toEqual(keys.slice(0, 64));
  });
});

describe("removeFilter", () => {
  it("removes one dimension", () => {
    expect(removeFilter([f("path", "/a"), f("os", "Linux")], "path")).toEqual([f("os", "Linux")]);
  });
});

describe("filterLabel", () => {
  it("labels each dimension", () => {
    expect(filterLabel(f("path", "/a"))).toEqual({ dimension: "Page", key: "/a" });
    expect(filterLabel(f("referrer", "news.example"))).toEqual({ dimension: "Referrer", key: "news.example" });
    expect(filterLabel(f("utmSource", "(none)"))).toEqual({ dimension: "Source", key: "No source" });
    expect(filterLabel(f("utmMedium", "(none)"))).toEqual({ dimension: "Medium", key: "No medium" });
    expect(filterLabel(f("utmCampaign", "(none)"))).toEqual({ dimension: "Campaign", key: "No campaign" });
    expect(filterLabel(f("ref", "(none)"))).toEqual({ dimension: "Ref", key: "No ref" });
    expect(filterLabel(f("device", "desktop"))).toEqual({ dimension: "Screen", key: "Desktop" });
    expect(filterLabel(f("browser", "Firefox"))).toEqual({ dimension: "Browser", key: "Firefox" });
    expect(filterLabel(f("os", "Linux"))).toEqual({ dimension: "System", key: "Linux" });
    expect(filterLabel(f("language", "de"))).toEqual({ dimension: "Language", key: "German" });
    expect(filterLabel(f("event", "signup"))).toEqual({ dimension: "Event", key: "signup" });
    expect(filterLabel(f("goal", "Signup"))).toEqual({ dimension: "Goal", key: "Signup" });
  });
  it("labels time zones", () => {
    expect(filterLabel(f("timeZone", "Europe/Berlin", "Europe/Busingen"))).toEqual({
      dimension: "Country",
      key: "Germany",
    });
    expect(filterLabel(f("timeZone", "Europe/Berlin", "Asia/Kolkata"))).toEqual({
      dimension: "Time zone",
      key: "Europe/Berlin, Asia/Kolkata",
    });
  });
  it("shows (none) referrer as Direct", () => {
    expect(filterLabel(f("referrer", "(none)"))).toEqual({ dimension: "Referrer", key: "Direct" });
  });
  it("shortens long lists", () => {
    expect(filterLabel(f("path", "a", "b", "c", "d", "e"))).toEqual({ dimension: "Page", key: "a, b, c and 2 more" });
  });
});
