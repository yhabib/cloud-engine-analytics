import assert from "node:assert/strict";
import { test } from "vitest";
import { headline, headlineText, subline } from "./headline.ts";

const total = (visitors: number) => ({ views: visitors, sessions: visitors, visitors, bounces: 0 });
const text = (rangeId: string, visitors: number, live?: number) =>
  headlineText("landing", headline({ rangeId, metric: "visitors", total: total(visitors), live }));

test("Realtime gives the live count in the present tense", () => {
  assert.equal(text("realtime", 9, 0), "landing has no visitors right now.");
  assert.equal(text("realtime", 9, 1), "landing has 1 visitor right now.");
  assert.equal(text("realtime", 9, 2), "landing has 2 visitors right now.");
  assert.equal(text("realtime", 9, 12345), "landing has 12,345 visitors right now.");
  assert.equal(text("realtime", 9), "landing has no visitors right now.");
});

test("the other ranges keep the metric value", () => {
  assert.equal(text("today", 1), "landing had 1 visitor today.");
  assert.equal(text("7d", 5), "landing had 5 visitors in the last 7 days.");
  assert.equal(text("mtd", 0), "landing had 0 visitors this month.");
});

test("so far today is never produced", () => {
  for (const id of ["realtime", "today", "yesterday", "7d", "30d", "mtd", "12m"]) {
    assert.ok(!text(id, 1, 1).includes("so far today"));
  }
});

test("visit duration pads the seconds and says no without sessions", () => {
  const dur = (t: { seconds: number; durationSessions: number }) =>
    headlineText(
      "landing",
      headline({
        rangeId: "30d",
        metric: "visit-duration",
        total: { views: 0, sessions: 0, visitors: 0, bounces: 0, ...t },
      }),
    );
  assert.equal(dur({ seconds: 250, durationSessions: 2 }), "landing had 2m 05s visit duration in the last 30 days.");
  assert.equal(dur({ seconds: 0, durationSessions: 0 }), "landing had no visit duration in the last 30 days.");
});

const DAY = 20424; // Tuesday, Dec 2, 2025
const counts = (visitors: number, extra = {}) => ({
  views: visitors * 2,
  sessions: visitors,
  visitors,
  bounces: 0,
  ...extra,
});
const line = (rangeId: string, cur: number, prev: number | null, extra = {}) => {
  const s = subline({
    rangeId,
    metric: "visitors",
    current: counts(cur),
    previous: prev === null ? null : counts(prev),
    ...extra,
  });
  return `${s.change?.text ?? ""}${s.rest}`;
};
const days = (values: number[]) => values.map((v, i) => ({ ...counts(v), label: String(i), start: DAY + i }));

test("subline names the compared period of each range", () => {
  assert.equal(line("today", 12, 10), "Up 20% on the same hours yesterday.");
  assert.equal(line("yesterday", 12, 10), "Up 20% on the day before.");
  assert.equal(line("7d", 12, 10), "Up 20% on the 7 days before.");
  assert.equal(line("30d", 12, 10), "Up 20% on the 30 days before.");
  assert.equal(line("12m", 12, 10), "Up 20% on the 12 months before.");
  assert.equal(line("mtd", 12, 10), "Up 20% on the same days last month.");
  assert.equal(line("custom", 12, 10, { days: 1 }), "Up 20% on the day before.");
  assert.equal(line("custom", 12, 10, { days: 14 }), "Up 20% on the 14 days before.");
});

test("subline: up is good, down is bad, same has no colour", () => {
  const up = subline({
    rangeId: "30d",
    metric: "visitors",
    current: counts(119),
    previous: counts(100),
  });
  assert.deepEqual(up.change, { text: "Up 19%", good: true });
  const down = subline({
    rangeId: "30d",
    metric: "visitors",
    current: counts(92),
    previous: counts(100),
  });
  assert.deepEqual(down.change, { text: "Down 8%", good: false });
  const same = subline({
    rangeId: "30d",
    metric: "visitors",
    current: counts(100),
    previous: counts(100),
  });
  assert.deepEqual(same.change, { text: "The same", good: null });
  assert.equal(`${same.change?.text}${same.rest}`, "The same as the 30 days before.");
});

test("subline: a lower bounce rate is good", () => {
  const cur = { views: 10, sessions: 10, visitors: 10, bounces: 3 };
  const prev = { views: 10, sessions: 10, visitors: 10, bounces: 5 };
  const s = subline({
    rangeId: "7d",
    metric: "bounce-rate",
    current: cur,
    previous: prev,
  });
  assert.deepEqual(s.change, { text: "Down 40%", good: true });
});

test("subline: no previous data gives no change", () => {
  const s = subline({
    rangeId: "30d",
    metric: "visitors",
    current: counts(5),
    previous: null,
  });
  assert.deepEqual(s, { change: null, rest: "", best: "" });
});

test("subline: Realtime and the note range", () => {
  const live = subline({
    rangeId: "realtime",
    metric: "visitors",
    current: counts(1),
    previous: counts(1),
  });
  assert.equal(live.change, null);
  assert.equal(live.rest, "The chart shows page views per minute. The tiles show today so far.");
  const note = subline({
    rangeId: "note",
    metric: "visitors",
    current: counts(2),
    previous: counts(1),
    series: days([1, 2]),
  });
  assert.deepEqual(note, { change: null, rest: "", best: "" });
});

test("subline: the best day for the count metrics", () => {
  const s = subline({
    rangeId: "30d",
    metric: "visitors",
    current: counts(5),
    previous: counts(5),
    series: days([3, 412, 7]),
  });
  assert.equal(s.best, "The best day was Wednesday, Dec 3, with 412.");
  const views = subline({
    rangeId: "30d",
    metric: "views",
    current: counts(5),
    previous: null,
    series: days([1, 2000]),
  });
  assert.equal(views.best, "The best day was Wednesday, Dec 3, with 4,000.");
  const duration = subline({
    rangeId: "30d",
    metric: "visit-duration",
    current: counts(5),
    previous: null,
    series: days([1, 2]),
  });
  assert.equal(duration.best, "");
});

test("subline: the earliest day wins a tie, all zero and one day give no best day", () => {
  const tie = subline({
    rangeId: "7d",
    metric: "visitors",
    current: counts(5),
    previous: null,
    series: days([4, 9, 9]),
  });
  assert.equal(tie.best, "The best day was Wednesday, Dec 3, with 9.");
  const zero = subline({
    rangeId: "7d",
    metric: "visitors",
    current: counts(0),
    previous: null,
    series: days([0, 0]),
  });
  assert.equal(zero.best, "");
  const one = subline({
    rangeId: "7d",
    metric: "visitors",
    current: counts(5),
    previous: null,
    series: days([5]),
  });
  assert.equal(one.best, "");
  const future = subline({
    rangeId: "7d",
    metric: "visitors",
    current: counts(5),
    previous: null,
    series: [...days([5]), { ...counts(0), label: "x", start: DAY + 1, future: true }],
  });
  assert.equal(future.best, "");
});
