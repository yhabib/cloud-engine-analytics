import { describe, expect, it } from "vitest";
import { tileChange } from "./tile-change.ts";

describe("tileChange", () => {
  it("says New when there is a value now and no data in the period before", () => {
    const fresh = {
      pct: 0,
      direction: "new",
      good: null,
      text: "New",
      label: "No data in the period before",
      previous: "",
    };
    expect(tileChange({ visitors: 5 }, { visitors: 0 }, "visitors")).toEqual(fresh);
    expect(tileChange({ visitors: 5 }, { visitors: 0 }, "visitors")?.text).toBe("New");
    expect(tileChange({ views: 10 }, null, "views")).toEqual(fresh);
    expect(tileChange({ views: 10 }, undefined, "views")).toEqual(fresh);
    expect(tileChange({ views: 30, sessions: 10, bounces: 3 }, { views: 0, sessions: 0 }, "bounce-rate")).toEqual(
      fresh,
    );
  });

  it("has no change when there is no value now, or when the period before has data but no value", () => {
    expect(tileChange({ views: 0 }, null, "views")).toBeNull();
    expect(tileChange({ sessions: 0 }, { sessions: 10, bounces: 4 }, "bounce-rate")).toBeNull();
    expect(tileChange({ sessions: 10, bounces: 3 }, { sessions: 10, bounces: 0 }, "bounce-rate")).toBeNull();
  });

  it("has no change for two periods with no data", () => {
    for (const metric of ["visitors", "views", "sessions", "bounce-rate", "visit-duration"]) {
      expect(tileChange({ views: 0 }, { views: 0 }, metric)).toBeNull();
      expect(tileChange({}, {}, metric)).toBeNull();
    }
  });

  it("says the same for zero now and zero before, when the period before has data", () => {
    const quiet = { views: 20, sessions: 10, visitors: 10, bounces: 0 };
    expect(tileChange(quiet, quiet, "bounce-rate")?.text).toBe("0%");
  });

  it("needs previous sessions for bounce rate and views per session, and current sessions for bounce rate", () => {
    const current = { views: 30, sessions: 10, bounces: 3 };
    expect(tileChange(current, { views: 20 }, "bounce-rate")).toBeNull();
    expect(tileChange(current, { views: 20 }, "views-per-session")).toBeNull();
    expect(tileChange({ views: 20 }, current, "bounce-rate")).toBeNull();
  });

  it("labels equal values as the same", () => {
    expect(tileChange({ visitors: 100 }, { visitors: 100 }, "visitors")).toEqual({
      pct: 0,
      direction: "same",
      good: null,
      text: "0%",
      label: "Same as the previous period",
      previous: "100",
    });
  });

  it("labels an increase as good and a decrease as bad for counts", () => {
    expect(tileChange({ views: 112 }, { views: 100 }, "views")).toEqual({
      pct: 12,
      direction: "up",
      good: true,
      text: "▲ 12%",
      label: "Up 12% from the previous period",
      previous: "100",
    });
    expect(tileChange({ sessions: 95 }, { sessions: 100 }, "sessions")).toEqual({
      pct: -5,
      direction: "down",
      good: false,
      text: "▼ 5%",
      label: "Down 5% from the previous period",
      previous: "100",
    });
  });

  it("names the chosen comparison", () => {
    expect(tileChange({ views: 105 }, { views: 100 }, "views", "last year")?.label).toBe("Up 5% from last year");
    expect(tileChange({ views: 100 }, { views: 100 }, "views", "last year")?.label).toBe("Same as last year");
  });

  it("formats the previous value in the metric's units", () => {
    expect(tileChange({ views: 1200 }, { views: 1000 }, "views")?.previous).toBe("1,000");
    expect(tileChange({ sessions: 10, bounces: 3 }, { sessions: 10, bounces: 4 }, "bounce-rate")?.previous).toBe("40%");
    expect(
      tileChange({ seconds: 300, durationSessions: 2 }, { seconds: 250, durationSessions: 2 }, "visit-duration")
        ?.previous,
    ).toBe("2m 05s");
  });

  it("uses relative change and favors a lower bounce rate", () => {
    const lower = { sessions: 10, bounces: 3 };
    const higher = { sessions: 10, bounces: 4 };
    expect(tileChange(lower, higher, "bounce-rate")).toMatchObject({ pct: -25, direction: "down", good: true });
    expect(tileChange(higher, lower, "bounce-rate")).toMatchObject({ pct: 33, direction: "up", good: false });
  });

  it("rounds to whole percents", () => {
    expect(tileChange({ views: 507, sessions: 5 }, { views: 100, sessions: 1 }, "views-per-session")).toMatchObject({
      pct: 1,
      direction: "up",
    });
    for (const views of [99.6, 100.4]) {
      expect(tileChange({ views }, { views: 100 }, "views")).toMatchObject({ pct: 0, direction: "same", good: null });
    }
  });

  it("formats large percentages with en-US grouping", () => {
    expect(tileChange({ views: 13 }, { views: 1 }, "views")).toMatchObject({
      text: "▲ 1,200%",
      label: "Up 1,200% from the previous period",
    });
  });

  it("favors a longer visit duration and hides change when previous duration is missing", () => {
    const longer = { seconds: 300, durationSessions: 2 };
    const shorter = { seconds: 200, durationSessions: 2 };
    expect(tileChange(longer, shorter, "visit-duration")).toMatchObject({ pct: 50, direction: "up", good: true });
    expect(tileChange(shorter, longer, "visit-duration")).toMatchObject({ pct: -33, direction: "down", good: false });
    expect(tileChange(longer, { views: 10, sessions: 2 }, "visit-duration")).toBeNull();
    expect(tileChange({ views: 10, sessions: 2 }, shorter, "visit-duration")).toBeNull();
    expect(tileChange(longer, { sessions: 2, seconds: 0, durationSessions: 2 }, "visit-duration")).toBeNull();
  });
});
