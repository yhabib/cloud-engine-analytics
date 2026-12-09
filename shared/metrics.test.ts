import { expect, test } from "vitest";
import { METRICS, DEFAULT_METRIC, metricValue, formatMetric, unitOf, durationTotals } from "./metrics.ts";

const count = { views: 7, sessions: 3, visitors: 2 };

test("ids and order", () => {
  expect(METRICS.map((m) => m.id)).toStrictEqual([
    "visitors",
    "views",
    "sessions",
    "views-per-session",
    "bounce-rate",
    "visit-duration",
  ]);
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

test("visit-duration value", () => {
  expect(metricValue({ seconds: 184, durationSessions: 2 }, "visit-duration")).toBe(92);
  expect(metricValue({ seconds: 0, durationSessions: 4 }, "visit-duration")).toBe(0);
  expect(metricValue({ seconds: 100, durationSessions: 0 }, "visit-duration")).toBe(null);
  expect(metricValue({ views: 5, sessions: 3 }, "visit-duration")).toBe(null);
  expect(metricValue(null, "visit-duration")).toBe(null);
});

test("visit-duration format and unit", () => {
  expect(formatMetric(0, "visit-duration")).toBe("0s");
  expect(formatMetric(45, "visit-duration")).toBe("45s");
  expect(formatMetric(47, "visit-duration")).toBe("47s");
  expect(formatMetric(59.4, "visit-duration")).toBe("59s");
  expect(formatMetric(59.6, "visit-duration")).toBe("1m 00s");
  expect(formatMetric(92, "visit-duration")).toBe("1m 32s");
  expect(formatMetric(120, "visit-duration")).toBe("2m 00s");
  expect(formatMetric(125, "visit-duration")).toBe("2m 05s");
  expect(formatMetric(3599, "visit-duration")).toBe("59m 59s");
  expect(formatMetric(3600, "visit-duration")).toBe("1h 00m");
  expect(formatMetric(3780, "visit-duration")).toBe("1h 03m");
  expect(formatMetric(3900, "visit-duration")).toBe("1h 05m");
  expect(formatMetric(null, "visit-duration")).toBe("\u2013");
  for (const v of [0, 1, 92, null]) expect(unitOf(v, "visit-duration")).toBe("visit duration");
});

test("durationTotals skips days without a duration row and finds first counted day", () => {
  const days = [
    { day: 10, views: 50, sessions: 20, visitors: 15, bounces: 5 },
    { day: 11, views: 30, sessions: 10, visitors: 8, bounces: 2 },
    { day: 12, views: 20, sessions: 5, visitors: 4, bounces: 1 },
  ];
  const durations = [
    { day: 11, seconds: 900 },
    { day: 12, seconds: 600 },
  ];
  expect(durationTotals(days, durations)).toStrictEqual({
    seconds: 1500,
    durationSessions: 15,
    firstDay: 11,
    hasUncounted: true,
  });
  expect(metricValue(durationTotals(days, durations), "visit-duration")).toBe(100);
  expect(durationTotals(days, [])).toStrictEqual({
    seconds: 0,
    durationSessions: 0,
    firstDay: null,
    hasUncounted: false,
  });
  expect(
    durationTotals(
      [
        { day: 10, views: 0, sessions: 0, visitors: 0, bounces: 0 },
        { day: 11, views: 10, sessions: 5, visitors: 4, bounces: 1 },
      ],
      [{ day: 11, seconds: 300 }],
    ),
  ).toStrictEqual({
    seconds: 300,
    durationSessions: 5,
    firstDay: 11,
    hasUncounted: false,
  });
});
