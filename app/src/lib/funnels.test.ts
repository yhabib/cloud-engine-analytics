import type { FunnelStep } from "@cloud-engine-analytics/shared/api-types.ts";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  conversionRate,
  finishText,
  funnelRows,
  leftText,
  percentText,
  readFunnelParam,
  stepLabel,
  withFunnel,
} from "./funnels.ts";

const params: {
  write: { path: string; name: string | null; href: string }[];
  read: { search: string; funnel: string | null }[];
} = JSON.parse(readFileSync(new URL("./fixtures/funnel-params.json", import.meta.url), "utf8"));

describe("funnel query parameter", () => {
  test.each(params.write)("writes $name on $path", ({ path, name, href }) => {
    expect(withFunnel(path, name)).toBe(href);
  });

  test.each(params.read)("reads $search", ({ search, funnel }) => {
    expect(readFunnelParam(search)).toBe(funnel);
  });

  test("accepts 64 code points and rejects 65", () => {
    const path = "/site/";
    const longest = "🛒".repeat(64);
    const tooLong = `${longest}x`;
    expect(readFunnelParam(withFunnel(path, longest).slice(path.length))).toBe(longest);
    expect(withFunnel(path, tooLong)).toBe(path);
    expect(readFunnelParam(`?funnel=${encodeURIComponent(tooLong)}`)).toBeNull();
  });

  test("rejects an invalid first value even when a later value is valid", () => {
    expect(readFunnelParam("?funnel=&funnel=Checkout")).toBeNull();
  });
});

const steps: FunnelStep[] = [{ event: "signup" }, { path: "/docs/*" }, { event: "purchase" }];

test("stepLabel distinguishes events and page paths", () => {
  expect(stepLabel({ event: "signup" })).toBe("Event: signup");
  expect(stepLabel({ path: "/docs/*" })).toBe("Page: /docs/*");
});

describe("funnelRows", () => {
  test("labels the steps and rounds percentages to one decimal", () => {
    expect(funnelRows(steps, [10, 7, 4])).toEqual([
      { label: "Event: signup", visitors: 10, ofFirst: 100, left: 3, leftPercent: 30 },
      { label: "Page: /docs/*", visitors: 7, ofFirst: 70, left: 3, leftPercent: 42.9 },
      { label: "Event: purchase", visitors: 4, ofFirst: 40, left: null, leftPercent: null },
    ]);
  });

  test.each([
    [0, 0],
    [0, 3],
  ])("uses null percentages with counts [%i, %i]", (first, second) => {
    const rows = funnelRows(steps.slice(0, 2), [first, second]);
    expect(rows.map(({ ofFirst }) => ofFirst)).toEqual([null, null]);
    expect(rows.map(({ leftPercent }) => leftPercent)).toEqual([first === 0 ? null : 100, null]);
  });

  test("shows everyone left before a zero step and null leftPercent on it", () => {
    const rows = funnelRows(steps, [5, 0, 0]);
    expect(rows.map(({ leftPercent }) => leftPercent)).toEqual([100, null, null]);
    expect(rows.map(({ left }) => left)).toEqual([5, 0, null]);
  });

  test("a step that grows counts as zero left", () => {
    const rows = funnelRows(steps, [5, 8, 2]);
    expect(rows.map(({ left, leftPercent }) => [left, leftPercent])).toEqual([
      [0, 0],
      [6, 75],
      [null, null],
    ]);
  });

  test("reads missing counts as zero", () => {
    expect(funnelRows(steps, [5]).map(({ visitors }) => visitors)).toEqual([5, 0, 0]);
  });

  test("coerces numeric strings and reads nonnumeric counts as zero", () => {
    const counts = ["10", "invalid", NaN] as unknown as number[];
    expect(funnelRows(steps, counts)).toEqual(funnelRows(steps, [10, 0, 0]));
  });
});

test.each([
  { visitors: [10, 7, 4], rate: 40 },
  { visitors: [3, 1], rate: 33.3 },
  { visitors: [0, 0], rate: null },
  { visitors: [5], rate: null },
  { visitors: [], rate: null },
])("conversionRate returns $rate for $visitors", ({ visitors, rate }) => {
  expect(conversionRate(visitors)).toBe(rate);
});

test.each([
  [40, "40.0%"],
  [33.3, "33.3%"],
  [null, "n/a"],
])("percentText formats %s as %s", (percent, text) => {
  expect(percentText(percent)).toBe(text);
});

describe("leftText and finishText", () => {
  test("format the lines", () => {
    const rows = funnelRows(steps, [18432, 6263, 2194]);
    expect(leftText(rows[0])).toBe("12,169 left here, 66.0%");
    expect(leftText(rows[2])).toBeNull();
    expect(finishText([18432, 6263, 2194])).toBe("11.9% of the visitors finish the flow");
  });

  test("a single step has no finish text", () => {
    expect(finishText([5])).toBeNull();
    expect(leftText(funnelRows(steps.slice(0, 1), [5])[0])).toBeNull();
  });
});
