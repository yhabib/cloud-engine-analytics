import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { noteDays, parseDay, parseParams } from "@cloud-engine-analytics/shared/range.js";
import { noteHref, parseRoute } from "@cloud-engine-analytics/shared/routes.js";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/note-links.json", import.meta.url), "utf8"));

for (const c of fixture) {
  const url = new URL(c.path, "https://app.example");
  if (c.parseOnly) {
    test(`reads ${c.path} as ${c.range}`, () => {
      assert.equal(parseParams(url.search).range, c.range);
      assert.equal(parseDay(url.search), null);
      assert.equal(parseRoute(url.pathname, url.search).name, "site");
    });
    continue;
  }
  test(`writes ${c.path}`, () => {
    assert.equal(noteHref(c.site, c.day, c.canister ? { canister: c.canister } : {}), c.path);
  });
  test(`reads ${c.path}`, () => {
    assert.deepEqual(parseRoute(url.pathname, url.search), { name: "site", site: c.site });
    assert.equal(parseParams(url.search).range, "note");
    assert.equal(parseDay(url.search), c.day);
    assert.deepEqual(noteDays(c.day), { from: c.from, to: c.to });
  });
  test(`${c.path} is a local link of the app`, () => {
    assert.match(url.pathname, /^\/site\/$/);
    assert.ok(url.search.startsWith("?id="));
  });
}
