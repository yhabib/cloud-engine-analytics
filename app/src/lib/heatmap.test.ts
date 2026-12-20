import { describe, expect, it } from "vitest";
import { heatDayLabel, heatRows, heatSpan, heatStep } from "./heatmap.ts";

const UTC = [{ from: 0, minutes: 0 }];
const PLUS_2 = [{ from: 0, minutes: 120 }];
// 2026-12-15 is a Tuesday.
const TODAY = Math.floor(Date.UTC(2026, 11, 15) / 86400000);
const NOW = Date.UTC(2026, 11, 15, 14, 30);
const row = (hour: number, visitors: number) => ({ hour, visitors, views: visitors, sessions: visitors, bounces: 0 });

describe("heatSpan", () => {
  it("covers 7 site days, today included", () => {
    expect(heatSpan(UTC, TODAY)).toEqual({ fromHour: (TODAY - 6) * 24, toHour: TODAY * 24 + 23 });
    expect(heatSpan(PLUS_2, TODAY)).toEqual({ fromHour: (TODAY - 6) * 24 - 2, toHour: TODAY * 24 + 21 });
  });
});

describe("heatStep", () => {
  it("uses a square-root scale of the largest cell", () => {
    expect(heatStep(0, 100)).toBe(0);
    expect(heatStep(1, 100)).toBe(1);
    expect(heatStep(6, 100)).toBe(1);
    expect(heatStep(25, 100)).toBe(2);
    expect(heatStep(50, 100)).toBe(3);
    expect(heatStep(100, 100)).toBe(4);
    expect(heatStep(3, 0)).toBe(0);
  });
});

describe("heatRows", () => {
  it("gives 7 rows of 24 cells, the newest day last", () => {
    const rows = heatRows([], UTC, TODAY, NOW);
    expect(rows).toHaveLength(7);
    expect(rows.every((r) => r.cells.length === 24)).toBe(true);
    expect(rows[0].day).toBe(TODAY - 6);
    expect(rows[6].label).toBe("Tue Dec 15");
    expect(heatDayLabel(TODAY - 1)).toBe("Mon Dec 14");
  });

  it("puts a UTC hour in the day and the hour of the site zone", () => {
    const rows = heatRows([row(TODAY * 24 - 1, 12), row(TODAY * 24 + 12, 3)], PLUS_2, TODAY, NOW);
    expect(rows[6].cells[1]).toMatchObject({ visitors: 12, step: 4 });
    expect(rows[6].cells[1].label).toBe("Tue Dec 15, 01:00 to 02:00, 12 visitors");
    expect(rows[6].cells[14]).toMatchObject({ visitors: 3, step: 2 });
    expect(rows[5].cells[23].visitors).toBe(0);
  });

  it("drops the hours outside the 7 days", () => {
    const rows = heatRows([row((TODAY - 7) * 24 + 5, 9), row((TODAY + 1) * 24, 9)], UTC, TODAY, NOW);
    expect(rows.flatMap((r) => r.cells).every((c) => c.visitors === 0)).toBe(true);
  });

  it("marks the hours that did not start yet", () => {
    const rows = heatRows([row(TODAY * 24 + 14, 1)], UTC, TODAY, NOW);
    expect(rows[6].cells[14]).toMatchObject({ future: false, visitors: 1 });
    expect(rows[6].cells[14].label).toBe("Tue Dec 15, 14:00 to 15:00, 1 visitor");
    expect(rows[6].cells[15]).toMatchObject({ future: true, step: 0 });
    expect(rows[5].cells[23].future).toBe(false);
  });
});
