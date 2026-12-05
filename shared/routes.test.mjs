import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isoOfDay } from "./range.js";
import { parseRoute, sitePath } from "./routes.js";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/routes.json", import.meta.url), "utf8"));

for (const { path, route } of fixture) {
  if (route === null) continue;
  test(`fixture ${path}`, () => {
    const url = new URL(path, "https://app.example");
    assert.deepEqual(parseRoute(url.pathname), route);
    const q = Object.fromEntries(url.searchParams);
    assert.equal(sitePath(route.site ?? null, q), path);
  });
}

test("home", () => {
  assert.deepEqual(parseRoute("/"), { name: "home" });
  assert.deepEqual(parseRoute("/index.html"), { name: "home" });
});

test("sites", () => {
  assert.deepEqual(parseRoute("/sites"), { name: "sites" });
  assert.deepEqual(parseRoute("/sites/"), { name: "sites" });
});

test("site with trailing slash", () => {
  assert.deepEqual(parseRoute("/sites/a-b/"), { name: "site", site: "a-b" });
});

test("unknown", () => {
  for (const p of ["/sites/Bad_ID", "/sites/a/b", "/foo", "/settings"]) {
    assert.deepEqual(parseRoute(p), { name: "unknown" }, p);
  }
});

test("sitePath", () => {
  assert.equal(sitePath(null), "/sites");
  assert.equal(
    sitePath("a", { canister: "rrkah-fqaaa-aaaaa-aaaaq-cai", range: "7d" }),
    "/sites/a?canister=rrkah-fqaaa-aaaaa-aaaaq-cai&range=7d",
  );
});

const custom = JSON.parse(readFileSync(new URL("./fixtures/custom-range.json", import.meta.url), "utf8"));

test("sitePath writes every custom-range fixture entry", () => {
  for (const { path, site, params, parseOnly } of custom) {
    if (parseOnly) continue;
    assert.equal(
      sitePath(site, {
        canister: params.canister ?? undefined,
        range: params.range,
        from: params.from == null ? undefined : isoOfDay(params.from),
        to: params.to == null ? undefined : isoOfDay(params.to),
        metric: params.metric,
        tz: params.tz,
      }),
      path,
    );
  }
});

const shareLinks = JSON.parse(
  readFileSync(new URL("../app/settings/fixtures/share-links.json", import.meta.url), "utf8"),
);

test("parseRoute reads every share-links fixture entry", () => {
  for (const row of shareLinks) {
    const url = new URL(row.url);
    assert.deepEqual(parseRoute(url.pathname), { name: "site", site: row.site });
    assert.equal(url.origin, row.origin);
    assert.equal(url.searchParams.get("canister"), row.canister);
  }
});

test("sitePath writes day last and noteHref builds the note link", async () => {
  const { noteHref } = await import("./routes.js");
  assert.equal(sitePath("a", { range: "note", day: 5, metric: "views" }), "/sites/a?range=note&metric=views&day=5");
  assert.equal(sitePath("a", { day: null }), "/sites/a");
  assert.equal(noteHref("a", 0), "/sites/a?range=note&day=0");
  assert.equal(noteHref("a", 9, { canister: "aaaaa-aa" }), "/sites/a?canister=aaaaa-aa&range=note&day=9");
});
