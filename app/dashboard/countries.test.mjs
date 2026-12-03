import test from "node:test";
import assert from "node:assert/strict";
import { countryOf, countries, flagOf } from "./countries.js";

test("countryOf resolves canonical zones", () => {
  assert.deepEqual(countryOf("Europe/Berlin"), { code: "DE", name: "Germany" });
  assert.equal(countryOf("America/New_York").code, "US");
  assert.equal(countryOf("America/Los_Angeles").code, "US");
});

test("countryOf resolves legacy links", () => {
  assert.equal(countryOf("Asia/Calcutta").code, "IN");
  assert.equal(countryOf("Europe/Kiev").code, "UA");
  assert.equal(countryOf("America/Buenos_Aires").code, "AR");
  assert.equal(countryOf("Asia/Saigon").code, "VN");
});

test("countryOf gives null for UTC, empty and unknown zones", () => {
  for (const z of ["UTC", "", "GMT", "Etc/GMT+5", "Mars/Base"]) assert.equal(countryOf(z), null);
});

test("countries sums, merges unknown and sorts", () => {
  const rows = [
    { key: "America/New_York", views: 5, sessions: 3, visitors: 2 },
    { key: "America/Los_Angeles", views: 4, sessions: 2, visitors: 1 },
    { key: "UTC", views: 1, sessions: 1, visitors: 1 },
    { key: "", views: 2, sessions: 1, visitors: 1 },
    { key: "Europe/Berlin", views: 3, sessions: 1, visitors: 1 },
    { key: "Europe/Paris", views: 3, sessions: 1, visitors: 1 },
  ];
  assert.deepEqual(countries(rows), [
    { key: "US", name: "United States", views: 9, sessions: 5, visitors: 3 },
    { key: "FR", name: "France", views: 3, sessions: 1, visitors: 1 },
    { key: "DE", name: "Germany", views: 3, sessions: 1, visitors: 1 },
    { key: "", name: "Unknown", views: 3, sessions: 2, visitors: 2 },
  ]);
  assert.deepEqual(countries([]), []);
});

test("flagOf maps two ASCII letters to regional indicators", () => {
  assert.equal(flagOf("DE"), "\u{1F1E9}\u{1F1EA}");
  assert.equal(flagOf("us"), "\u{1F1FA}\u{1F1F8}");
  assert.equal(flagOf(""), "");
  assert.equal(flagOf("USA"), "");
  assert.equal(flagOf("1A"), "");
});
