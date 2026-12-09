import { describe, expect, it } from "vitest";
import { goalRows, rateText } from "./conversions.ts";

describe("goalRows", () => {
  it("computes rates in stored order", () => {
    expect(
      goalRows({
        firstDay: 20400,
        partial: false,
        visitors: 200,
        goals: [
          { name: "Signup", visitors: 25, conversions: 30, currency: null, revenue: null, revenueCount: null },
          { name: "Docs", visitors: 100, conversions: 140, currency: null, revenue: null, revenueCount: null },
        ],
      }),
    ).toEqual([
      { name: "Signup", visitors: 25, conversions: 30, rate: 12.5 },
      { name: "Docs", visitors: 100, conversions: 140, rate: 50 },
    ]);
  });

  it("returns null rate when range visitors is 0", () => {
    expect(
      goalRows({
        firstDay: null,
        partial: false,
        visitors: 0,
        goals: [{ name: "Signup", visitors: 3, conversions: 5, currency: null, revenue: null, revenueCount: null }],
      }),
    ).toEqual([{ name: "Signup", visitors: 3, conversions: 5, rate: null }]);
  });

  it("returns null rate when goal visitors is 0 even with conversions", () => {
    expect(
      goalRows({
        firstDay: 20400,
        partial: false,
        visitors: 100,
        goals: [{ name: "Signup", visitors: 0, conversions: 4, currency: null, revenue: null, revenueCount: null }],
      }),
    ).toEqual([{ name: "Signup", visitors: 0, conversions: 4, rate: null }]);
  });

  it("handles zero conversions", () => {
    expect(
      goalRows({
        firstDay: 20400,
        partial: false,
        visitors: 100,
        goals: [{ name: "Signup", visitors: 0, conversions: 0, currency: null, revenue: null, revenueCount: null }],
      }),
    ).toEqual([{ name: "Signup", visitors: 0, conversions: 0, rate: null }]);
  });

  it("rounds rates to one decimal place", () => {
    expect(
      goalRows({
        firstDay: 20400,
        partial: false,
        visitors: 3,
        goals: [
          { name: "One third", visitors: 1, conversions: 1, currency: null, revenue: null, revenueCount: null },
          { name: "Two thirds", visitors: 2, conversions: 2, currency: null, revenue: null, revenueCount: null },
        ],
      }),
    ).toEqual([
      { name: "One third", visitors: 1, conversions: 1, rate: 33.3 },
      { name: "Two thirds", visitors: 2, conversions: 2, rate: 66.7 },
    ]);
  });

  it("returns an empty list when there are no goals", () => {
    expect(
      goalRows({
        firstDay: 20400,
        partial: false,
        visitors: 50,
        goals: [],
      }),
    ).toEqual([]);
  });
});

describe("rateText", () => {
  it("formats a rate with one decimal and returns empty string for null", () => {
    expect(rateText(12.5)).toBe("12.5%");
    expect(rateText(50)).toBe("50.0%");
    expect(rateText(0)).toBe("0.0%");
    expect(rateText(null)).toBe("");
  });
});
