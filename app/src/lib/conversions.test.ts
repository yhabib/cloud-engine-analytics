import { describe, expect, it, vi } from "vitest";
import { goalRows, moneyText, rateText, revenueCell, revenueText, type GoalRow } from "./conversions.ts";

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
      {
        name: "Signup",
        visitors: 25,
        conversions: 30,
        rate: 12.5,
        currency: null,
        revenue: null,
        revenueCount: null,
        average: null,
      },
      {
        name: "Docs",
        visitors: 100,
        conversions: 140,
        rate: 50,
        currency: null,
        revenue: null,
        revenueCount: null,
        average: null,
      },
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
    ).toEqual([
      {
        name: "Signup",
        visitors: 3,
        conversions: 5,
        rate: null,
        currency: null,
        revenue: null,
        revenueCount: null,
        average: null,
      },
    ]);
  });

  it("returns null rate when goal visitors is 0 even with conversions", () => {
    expect(
      goalRows({
        firstDay: 20400,
        partial: false,
        visitors: 100,
        goals: [{ name: "Signup", visitors: 0, conversions: 4, currency: null, revenue: null, revenueCount: null }],
      }),
    ).toEqual([
      {
        name: "Signup",
        visitors: 0,
        conversions: 4,
        rate: null,
        currency: null,
        revenue: null,
        revenueCount: null,
        average: null,
      },
    ]);
  });

  it("handles zero conversions", () => {
    expect(
      goalRows({
        firstDay: 20400,
        partial: false,
        visitors: 100,
        goals: [{ name: "Signup", visitors: 0, conversions: 0, currency: null, revenue: null, revenueCount: null }],
      }),
    ).toEqual([
      {
        name: "Signup",
        visitors: 0,
        conversions: 0,
        rate: null,
        currency: null,
        revenue: null,
        revenueCount: null,
        average: null,
      },
    ]);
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
      {
        name: "One third",
        visitors: 1,
        conversions: 1,
        rate: 33.3,
        currency: null,
        revenue: null,
        revenueCount: null,
        average: null,
      },
      {
        name: "Two thirds",
        visitors: 2,
        conversions: 2,
        rate: 66.7,
        currency: null,
        revenue: null,
        revenueCount: null,
        average: null,
      },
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

describe("moneyText", () => {
  it("formats currencies with Intl", () => {
    expect(moneyText(59970, "USD")).toBe("$59.97");
    expect(moneyText(59970, "EUR")).toBe("€59.97");
    expect(moneyText(1500000, "JPY")).toBe("¥1,500");
    expect(moneyText(0, "USD")).toBe("$0.00");
    expect(moneyText(1234567890, "USD")).toBe("$1,234,567.89");
    expect(moneyText(1234, "USD")).toBe("$1.23");
  });

  it("falls back to the amount with up to 3 decimals and the code", () => {
    const real = Intl.NumberFormat;
    const spy = vi.spyOn(Intl, "NumberFormat").mockImplementation(function (
      l?: string | string[],
      o?: Intl.NumberFormatOptions,
    ) {
      if (o?.style === "currency") throw new RangeError("bad currency");
      return new real(l, o);
    } as unknown as typeof Intl.NumberFormat);
    try {
      expect(moneyText(19990, "ZZZ")).toBe("19.99 ZZZ");
      expect(moneyText(1234, "ZZZ")).toBe("1.234 ZZZ");
      expect(moneyText(5000, "ZZZ")).toBe("5 ZZZ");
    } finally {
      spy.mockRestore();
    }
  });
});

describe("goalRows revenue", () => {
  const rows = (revenue: number | null, revenueCount: number | null, currency: string | null = "USD") =>
    goalRows({
      firstDay: 1,
      partial: false,
      visitors: 10,
      goals: [{ name: "P", visitors: 1, conversions: 3, currency, revenue, revenueCount }],
    })[0];

  it("computes the rounded average", () => {
    expect(rows(59970, 3)).toMatchObject({ currency: "USD", revenue: 59970, revenueCount: 3, average: 19990 });
    expect(rows(1000, 3)?.average).toBe(333);
    expect(rows(2000, 3)?.average).toBe(667);
  });

  it("has a null average when revenueCount is 0", () => {
    expect(rows(0, 0)).toMatchObject({ revenue: 0, revenueCount: 0, average: null });
  });

  it("has nulls for a goal without currency", () => {
    expect(rows(null, null, null)).toMatchObject({ currency: null, revenue: null, revenueCount: null, average: null });
  });
});

describe("revenueText", () => {
  const row = (currency: string | null, revenue: number | null, average: number | null): GoalRow => ({
    name: "P",
    visitors: 1,
    conversions: 1,
    rate: null,
    currency,
    revenue,
    revenueCount: null,
    average,
  });

  it("shows total and average", () => {
    expect(revenueText(row("USD", 59970, 19990))).toBe("$59.97 revenue · $19.99 average");
  });
  it("shows only the total without an average", () => {
    expect(revenueText(row("USD", 0, null))).toBe("$0.00 revenue");
  });
  it("is empty without currency or revenue", () => {
    expect(revenueText(row(null, null, null))).toBe("");
    expect(revenueText(row("USD", null, null))).toBe("");
  });
});

describe("revenueCell", () => {
  const base: GoalRow = {
    name: "Purchase",
    visitors: 1,
    conversions: 1,
    rate: null,
    currency: "USD",
    revenue: 59970,
    revenueCount: null,
    average: 19990,
  };
  it("has text and label with a currency", () => {
    expect(revenueCell(base)).toEqual({ text: "$59.97", label: "$59.97 revenue · $19.99 average" });
  });
  it("has no average in the label without one", () => {
    expect(revenueCell({ ...base, average: null })).toEqual({ text: "$59.97", label: "$59.97 revenue" });
  });
  it("is an en dash without a currency or revenue", () => {
    expect(revenueCell({ ...base, currency: null })).toEqual({ text: "–", label: "No revenue" });
    expect(revenueCell({ ...base, revenue: null })).toEqual({ text: "–", label: "No revenue" });
  });
});
