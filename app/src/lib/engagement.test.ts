import { describe, expect, it } from "vitest";
import { averageDepth, averageSeconds, durationText, engagementRows, hasEngagement } from "./engagement.ts";

const row = { key: "/", seconds: 2760, depth: 1920, count: 30 };

describe("engagement averages", () => {
  it("leaves both values empty when there are no samples", () => {
    expect(averageSeconds({ ...row, count: 0 })).toBeNull();
    expect(averageDepth({ ...row, count: 0 })).toBeNull();
  });

  it.each([-1, NaN, Infinity])("leaves duration empty for an invalid count of %s", (count) => {
    expect(averageSeconds({ ...row, count })).toBeNull();
  });

  it("rounds both averages to whole numbers", () => {
    const sample = { ...row, seconds: 183, depth: 127, count: 2 };
    expect(averageSeconds(sample)).toBe(92);
    expect(averageDepth(sample)).toBe(64);
  });

  it("caps scroll depth at 100", () => {
    expect(averageDepth({ ...row, depth: 4000 })).toBe(100);
  });
});

it("formats duration the same way as the Visit duration tile", () => {
  expect(durationText(92)).toBe("1m 32s");
  expect(durationText(45)).toBe("45s");
  expect(durationText(3720)).toBe("1h 02m");
  expect(durationText(null)).toBe("");
});

it("requires at least one row with engagement samples", () => {
  const empty = { ...row, count: 0 };
  expect(hasEngagement([])).toBe(false);
  expect(hasEngagement([empty])).toBe(false);
  expect(hasEngagement([empty, row])).toBe(true);
});

it("orders engagement by page views, then by key, with unknown pages last", () => {
  const pages = [
    { key: "/c", views: 1 },
    { key: "/b", views: 5 },
    { key: "/", views: 8 },
    { key: "/a", views: 5 },
    { key: "/only-page", views: 2 },
  ];
  const rows = ["/missing-z", "/b", "/c", "/", "/missing-a", "/a"].map((key) => ({ ...row, key }));
  expect(engagementRows(pages, rows)).toEqual(
    ["/", "/a", "/b", "/c", "/missing-a", "/missing-z"].map((key) => ({ key, seconds: 92, depth: 64 })),
  );
});
