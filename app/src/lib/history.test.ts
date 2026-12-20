import { expect, test } from "vitest";
import { isHistoryStep } from "./history.ts";

test("a new period, comparison or filter is a step", () => {
  expect(isHistoryStep("?id=a&range=30d", "/site/?id=a&range=7d")).toBe(true);
  expect(isHistoryStep("?id=a&range=30d", "/site/?id=a&range=30d&compare=off")).toBe(true);
  expect(isHistoryStep("?id=a&range=30d", "/site/?id=a&range=30d&f.path=/docs/")).toBe(true);
  expect(isHistoryStep("?id=a&range=30d&f.path=/docs/", "/site/?id=a&range=30d")).toBe(true);
  expect(
    isHistoryStep(
      "?id=a&range=custom&from=2026-11-20&to=2026-11-24",
      "/site/?id=a&range=custom&from=2026-11-21&to=2026-11-24",
    ),
  ).toBe(true);
});

test("a metric, a chart view or a zone is not a step", () => {
  expect(isHistoryStep("?id=a&range=30d", "/site/?id=a&range=30d&metric=views")).toBe(false);
  expect(isHistoryStep("?id=a&range=30d", "/site/?id=a&range=30d&view=hours")).toBe(false);
  expect(isHistoryStep("?id=a&range=30d&tz=utc", "/site/?id=a&range=30d")).toBe(false);
});

test("the order of the parameters does not count", () => {
  expect(
    isHistoryStep("?f.path=/a&f.browser=Firefox&range=30d", "/site/?id=a&range=30d&f.browser=Firefox&f.path=/a"),
  ).toBe(false);
});
