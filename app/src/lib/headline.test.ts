import assert from "node:assert/strict";
import { test } from "vitest";
import { headline, headlineText } from "./headline.ts";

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
