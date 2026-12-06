import { expect, test } from "vitest";
import { METRICS, DEFAULT_METRIC, metricValue, formatMetric, unitOf } from "./metrics.ts";

const count = { views: 7, sessions: 3, visitors: 2 };

test("ids and order", () => {
  expect(METRICS.map((m) => m.id)).toStrictEqual(["visitors", "views", "sessions", "views-per-session", "bounce-rate"]);
  expect(DEFAULT_METRIC).toBe("visitors");
});

test("metricValue for each metric", () => {
  expect(metricValue(count, "visitors")).toBe(2);
  expect(metricValue(count, "views")).toBe(7);
  expect(metricValue(count, "sessions")).toBe(3);
  expect(metricValue(count, "views-per-session")).toBe(7 / 3);
});

test("views per session with 0 sessions is 0", () => {
  expect(metricValue({ views: 5, sessions: 0, visitors: 0 }, "views-per-session")).toBe(0);
});

test("formatMetric", () => {
  expect(formatMetric(1225, "views")).toBe("1,225");
  expect(formatMetric(1224.6, "visitors")).toBe("1,225");
  expect(formatMetric(2.26, "views-per-session")).toBe("2.3");
  expect(formatMetric(1, "views-per-session")).toBe("1.0");
});

test("unitOf is singular only for a rounded 1 of a count metric", () => {
  expect(unitOf(1, "visitors")).toBe("visitor");
  expect(unitOf(1, "views")).toBe("page view");
  expect(unitOf(1, "sessions")).toBe("session");
  expect(unitOf(1, "views-per-session")).toBe("views per session");
  expect(unitOf(1.0, "views-per-session")).toBe("views per session");
  expect(unitOf(2, "visitors")).toBe("visitors");
  expect(unitOf(0, "views")).toBe("page views");
});

test("bounce-rate value", () => {
  expect(metricValue({ views: 9, sessions: 4, visitors: 3, bounces: 3 }, "bounce-rate")).toBe(0.75);
  expect(metricValue({ sessions: 4 }, "bounce-rate")).toBe(0);
  expect(metricValue({ sessions: 0, bounces: 0 }, "bounce-rate")).toBe(null);
  expect(metricValue({ views: 2, visitors: 1, bounces: 1 }, "bounce-rate")).toBe(null);
});

test("bounce-rate format and null", () => {
  expect(formatMetric(0.42, "bounce-rate")).toBe("42%");
  expect(formatMetric(0.425, "bounce-rate")).toBe("43%");
  expect(formatMetric(1, "bounce-rate")).toBe("100%");
  expect(formatMetric(null, "bounce-rate")).toBe("\u2013");
  expect(formatMetric(null, "visitors")).toBe("\u2013");
});

test("bounce-rate unit", () => {
  for (const v of [0, 1, 0.42, null]) expect(unitOf(v, "bounce-rate")).toBe("bounce rate");
});
