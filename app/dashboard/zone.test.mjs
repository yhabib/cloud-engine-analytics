import { test } from "node:test";
import assert from "node:assert/strict";
import { ZONES, DEFAULT_ZONE, zoneName, hourLabel, hourDay, zoneNote } from "./zone.js";

const H = (iso) => Date.parse(iso) / 3600000;
const tz = (timeZone) => ({ timeZone });

test("constants", () => {
  assert.deepEqual(ZONES, ["local", "utc"]);
  assert.equal(DEFAULT_ZONE, "local");
});

test("hourLabel in several zones", () => {
  const h = H("2026-03-03T10:00:00Z");
  assert.equal(hourLabel(h, "utc"), "10:00");
  assert.equal(hourLabel(h, "utc", tz("Asia/Tokyo")), "10:00");
  assert.equal(hourLabel(h, "local", tz("Europe/Berlin")), "11:00");
  assert.equal(hourLabel(h, "local", tz("America/New_York")), "05:00");
  assert.equal(hourLabel(h, "local", tz("Asia/Kolkata")), "15:30");
});

test("hourLabel shows midnight as 00:00", () => {
  assert.equal(hourLabel(H("2026-03-03T00:00:00Z"), "utc"), "00:00");
  assert.equal(hourLabel(H("2026-03-03T23:00:00Z"), "local", tz("Europe/Berlin")), "00:00");
});

test("hourDay crosses the date", () => {
  const h = H("2026-03-03T02:00:00Z");
  assert.equal(hourDay(h, "local", tz("America/Los_Angeles")), "Mon, Mar 2");
  assert.equal(hourDay(h, "utc"), "Tue, Mar 3");
});

test("daylight saving", () => {
  assert.equal(hourLabel(H("2026-03-29T01:00:00Z"), "local", tz("Europe/Berlin")), "03:00");
  assert.equal(hourLabel(H("2026-03-28T23:00:00Z"), "local", tz("Europe/Berlin")), "00:00");
});

test("zoneName", () => {
  assert.equal(zoneName("utc"), "UTC");
  assert.equal(zoneName("local", tz("Europe/Berlin")), "Europe/Berlin");
  const n = zoneName("local");
  assert.equal(typeof n, "string");
  assert.ok(n.length > 0);
});

test("zoneNote", () => {
  const o = tz("Europe/Berlin");
  assert.equal(
    zoneNote({ kind: "hour", zone: "local" }, o),
    "Hours are in your time zone (Europe/Berlin). Totals and lists count the whole UTC day.",
  );
  assert.equal(
    zoneNote({ kind: "hour", zone: "utc" }, o),
    "Hours are in UTC. Totals and lists count the whole UTC day.",
  );
  for (const kind of ["day", "month"]) {
    for (const zone of ZONES) {
      assert.equal(zoneNote({ kind, zone }, o), "Days are UTC days, from 00:00 to 24:00 UTC.");
    }
  }
  for (const zone of ZONES) assert.equal(zoneNote({ kind: "minute", zone }, o), null);
});
