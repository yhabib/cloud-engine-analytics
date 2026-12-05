import test from "node:test";
import assert from "node:assert/strict";
import { METRICS, DEFAULT_METRIC, metricValue, formatMetric, unitOf } from "./metrics.js";

const count = { views: 7, sessions: 3, visitors: 2 };

test("ids and order", () => {
  assert.deepEqual(
    METRICS.map((m) => m.id),
    ["visitors", "views", "sessions", "views-per-session", "bounce-rate"],
  );
  assert.equal(DEFAULT_METRIC, "visitors");
});

test("metricValue for each metric", () => {
  assert.equal(metricValue(count, "visitors"), 2);
  assert.equal(metricValue(count, "views"), 7);
  assert.equal(metricValue(count, "sessions"), 3);
  assert.equal(metricValue(count, "views-per-session"), 7 / 3);
});

test("views per session with 0 sessions is 0", () => {
  assert.equal(metricValue({ views: 5, sessions: 0, visitors: 0 }, "views-per-session"), 0);
});

test("formatMetric", () => {
  assert.equal(formatMetric(1225, "views"), "1,225");
  assert.equal(formatMetric(1224.6, "visitors"), "1,225");
  assert.equal(formatMetric(2.26, "views-per-session"), "2.3");
  assert.equal(formatMetric(1, "views-per-session"), "1.0");
});

test("unitOf is singular only for a rounded 1 of a count metric", () => {
  assert.equal(unitOf(1, "visitors"), "visitor");
  assert.equal(unitOf(1, "views"), "page view");
  assert.equal(unitOf(1, "sessions"), "session");
  assert.equal(unitOf(1, "views-per-session"), "views per session");
  assert.equal(unitOf(1.0, "views-per-session"), "views per session");
  assert.equal(unitOf(2, "visitors"), "visitors");
  assert.equal(unitOf(0, "views"), "page views");
});

test("bounce-rate value", () => {
  assert.equal(metricValue({ views: 9, sessions: 4, visitors: 3, bounces: 3 }, "bounce-rate"), 0.75);
  assert.equal(metricValue({ sessions: 4 }, "bounce-rate"), 0);
  assert.equal(metricValue({ sessions: 0, bounces: 0 }, "bounce-rate"), null);
  assert.equal(metricValue({ views: 2, visitors: 1, bounces: 1 }, "bounce-rate"), null);
});

test("bounce-rate format and null", () => {
  assert.equal(formatMetric(0.42, "bounce-rate"), "42%");
  assert.equal(formatMetric(0.425, "bounce-rate"), "43%");
  assert.equal(formatMetric(1, "bounce-rate"), "100%");
  assert.equal(formatMetric(null, "bounce-rate"), "\u2013");
  assert.equal(formatMetric(null, "visitors"), "\u2013");
});

test("bounce-rate unit", () => {
  for (const v of [0, 1, 0.42, null]) assert.equal(unitOf(v, "bounce-rate"), "bounce rate");
});
