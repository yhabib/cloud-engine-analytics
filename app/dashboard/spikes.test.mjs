import { test } from "node:test";
import assert from "node:assert/strict";
import {
  SPIKE_FACTOR,
  SPIKE_MIN_GAIN,
  SPIKE_MIN_SAMPLES,
  SPIKE_METRICS,
  weekdayOf,
  median,
  findSpikes,
  topOfDay,
} from "./spikes.js";

const row = (day, visitors, extra = {}) => ({ day, views: 0, sessions: 0, visitors, bounces: 0, ...extra });
// days 7, 14, 21, 28 share a weekday with day 0 (+7k)
const week = (vals) => vals.map((v, i) => row(7 * (i + 1), v));

test("constants", () => {
  assert.equal(SPIKE_FACTOR, 2);
  assert.equal(SPIKE_MIN_GAIN, 5);
  assert.equal(SPIKE_MIN_SAMPLES, 3);
  assert.deepEqual(SPIKE_METRICS, ["visitors", "views", "sessions"]);
});

test("weekdayOf", () => {
  assert.equal(weekdayOf(0), 4);
  assert.equal(weekdayOf(3), 0);
  assert.equal(weekdayOf(20000), new Date(20000 * 86400000).getUTCDay());
  const w = weekdayOf(-5);
  assert.ok(w >= 0 && w <= 6);
  assert.equal(w, new Date(-5 * 86400000).getUTCDay());
});

test("median", () => {
  assert.equal(median([]), null);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  const a = [5, 1, 3];
  median(a);
  assert.deepEqual(a, [5, 1, 3]);
});

test("findSpikes: basic spike", () => {
  const b = week([30, 10, 10, 10, 10]);
  const r = findSpikes(b, [7], "visitors");
  assert.deepEqual(r.get(7), { value: 30, median: 10 });
  assert.equal(r.size, 1);
});

test("findSpikes: exactly 2x with gain >= 5", () => {
  assert.ok(findSpikes(week([20, 10, 10, 10]), [7], "visitors").has(7));
});

test("findSpikes: gain under 5", () => {
  assert.equal(findSpikes(week([3, 1, 1, 1]), [7], "visitors").size, 0);
});

test("findSpikes: too few samples", () => {
  assert.equal(findSpikes(week([30, 10, 10]), [7], "visitors").size, 0);
});

test("findSpikes: other weekdays ignored", () => {
  const b = [row(7, 30), row(14, 10), row(21, 10), row(8, 10), row(9, 10), row(10, 10)];
  assert.equal(findSpikes(b, [7], "visitors").size, 0);
});

test("findSpikes: judged day is not its own sample", () => {
  // without the day itself only 2 samples remain
  assert.equal(findSpikes(week([30, 10, 10]), [7], "visitors").size, 0);
  // a huge day does not shift the median of the others
  assert.equal(findSpikes(week([100, 10, 10, 10]), [7], "visitors").get(7).median, 10);
});

test("findSpikes: day missing from baseline", () => {
  assert.equal(findSpikes(week([10, 10, 10, 10]), [35], "visitors").size, 0);
});

test("findSpikes: metric fields", () => {
  const b = [7, 14, 21, 28].map((d, i) => row(d, 0, { views: i === 0 ? 40 : 10, sessions: i === 0 ? 0 : 0 }));
  assert.ok(findSpikes(b, [7], "views").has(7));
  assert.equal(findSpikes(b, [7], "sessions").size, 0);
  assert.equal(findSpikes(b, [7], "visitors").size, 0);
  const s = [7, 14, 21, 28].map((d, i) => row(d, 0, { sessions: i === 0 ? 40 : 10 }));
  assert.ok(findSpikes(s, [7], "sessions").has(7));
});

test("findSpikes: unsupported metrics and bad inputs", () => {
  const b = week([30, 10, 10, 10]);
  assert.equal(findSpikes(b, [7], "bounce-rate").size, 0);
  assert.equal(findSpikes(b, [7], "views-per-session").size, 0);
  assert.ok(findSpikes(null, [7], "visitors") instanceof Map);
  assert.equal(findSpikes(null, [7], "visitors").size, 0);
  assert.equal(findSpikes(b, "x", "visitors").size, 0);
  assert.equal(findSpikes({}, {}, "visitors").size, 0);
});

test("topOfDay", () => {
  const ref = (key, visitors) => ({ key, views: 0, sessions: 0, visitors });
  assert.deepEqual(topOfDay({ referrers: [ref("a", 1), ref("b", 5)], paths: [ref("/x", 2), ref("/y", 1)] }), {
    source: "b",
    page: "/x",
  });
  assert.deepEqual(topOfDay({ referrers: [ref("a", 3), ref("b", 3)], paths: [ref("/x", 3), ref("/y", 3)] }), {
    source: "a",
    page: "/x",
  });
  assert.equal(topOfDay({ referrers: [ref("", 4), ref("a", 1)] }).source, "Direct");
  assert.equal(topOfDay({ referrers: [ref("(none)", 4)] }).source, "Direct");
  assert.deepEqual(topOfDay({ referrers: [], paths: [] }), { source: null, page: null });
  assert.deepEqual(topOfDay({}), { source: null, page: null });
  assert.deepEqual(topOfDay(undefined), { source: null, page: null });
  assert.deepEqual(topOfDay(null), { source: null, page: null });
});
