import { describe, expect, it } from "vitest";
import { geoDocsUrl, geoTableState } from "./geo-table.ts";

const at = (iso: string) => new Date(iso);

describe("geoTableState", () => {
  it("is none without a table", () => {
    expect(geoTableState("", at("2026-12-15T00:00:00Z"))).toEqual({ kind: "none" });
  });
  it("is fresh at 2 months and stale at 3", () => {
    expect(geoTableState("2026-10", at("2026-12-01T00:00:00Z"))).toEqual({ kind: "fresh", version: "2026-10" });
    expect(geoTableState("2026-09", at("2026-12-31T23:59:59Z"))).toEqual({ kind: "stale", version: "2026-09" });
  });
  it("crosses the year boundary", () => {
    expect(geoTableState("2026-10", at("2027-01-05T00:00:00Z"))).toEqual({ kind: "stale", version: "2026-10" });
    expect(geoTableState("2026-11", at("2027-01-05T00:00:00Z"))).toEqual({ kind: "fresh", version: "2026-11" });
  });
  it("treats a future month as fresh", () => {
    expect(geoTableState("2027-05", at("2026-12-01T00:00:00Z"))).toEqual({ kind: "fresh", version: "2027-05" });
  });
  it("treats a version that is not YYYY-MM as fresh", () => {
    for (const v of ["abc", "2026-13", "2026-00", "2026-9", "2026-09-01"]) {
      expect(geoTableState(v, at("2030-01-01T00:00:00Z"))).toEqual({ kind: "fresh", version: v });
    }
  });
});

describe("geoDocsUrl", () => {
  it("adds the anchor", () => {
    expect(geoDocsUrl("https://x.test/docs/")).toBe("https://x.test/docs/#countries-from-ip");
  });
  it("replaces a fragment", () => {
    expect(geoDocsUrl("https://x.test/docs/#memory")).toBe("https://x.test/docs/#countries-from-ip");
  });
});
