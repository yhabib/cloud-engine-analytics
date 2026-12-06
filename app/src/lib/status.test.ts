import assert from "node:assert/strict";
import { test } from "vitest";
import { reportStatus } from "./status.ts";

test("loading", () => assert.equal(reportStatus({ kind: "loading" }), "Loading."));

test("report uses the range phrase", () => {
  assert.equal(
    reportStatus({ kind: "report", site: "example.com", rangeId: "7d" }),
    "Report for example.com, last 7 days.",
  );
  assert.equal(
    reportStatus({ kind: "report", site: "example.com", rangeId: "mtd" }),
    "Report for example.com, this month.",
  );
});

test("report in Realtime says right now", () => {
  assert.equal(
    reportStatus({ kind: "report", site: "landing", rangeId: "realtime" }),
    "Report for landing, right now.",
  );
});

test("report falls back to the default range", () => {
  assert.equal(reportStatus({ kind: "report", site: "a.com", rangeId: "nope" }), "Report for a.com, last 30 days.");
});

test("sites", () => {
  assert.equal(reportStatus({ kind: "sites", count: 1, query: "" }), "1 site.");
  assert.equal(reportStatus({ kind: "sites", count: 3, query: "" }), "3 sites.");
  assert.equal(reportStatus({ kind: "sites", count: 0, query: "" }), "0 sites.");
  assert.equal(reportStatus({ kind: "sites", count: 0, query: "  " }), "0 sites.");
  assert.equal(reportStatus({ kind: "sites", count: 0, query: " x " }), "No site matches your search.");
  assert.equal(reportStatus({ kind: "sites", count: 2, query: "x" }), "2 sites.");
});

test("other kinds are empty", () => {
  for (const kind of ["notice", "error", "onboarding", "other", undefined]) assert.equal(reportStatus({ kind }), "");
});
