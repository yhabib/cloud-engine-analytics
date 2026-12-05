import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { redirectTarget } from "./sites-redirect.js";

const rows = JSON.parse(readFileSync(new URL("../../shared/fixtures/legacy-sites.json", import.meta.url), "utf8"));

function loc(from, hash = "") {
  const u = new URL(from, "https://app.example");
  return { pathname: u.pathname, search: u.search, hash };
}

test("every fixture row redirects to its target", () => {
  assert.ok(rows.length >= 8);
  for (const { from, to } of rows) assert.equal(redirectTarget(loc(from)), to, from);
});

test("the hash is kept", () => {
  assert.equal(redirectTarget(loc("/sites/landing", "#add-site")), "/site/?id=landing#add-site");
  assert.equal(redirectTarget(loc("/sites/", "#x")), "/#x");
});
