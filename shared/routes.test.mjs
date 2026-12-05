import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isoOfDay } from "./range.js";
import { legacySitesTarget, parseRoute, settingsPath, sitePath } from "./routes.js";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/routes.json", import.meta.url), "utf8"));

for (const { path, route } of fixture) {
  if (route === null) continue;
  test(`fixture ${path}`, () => {
    const url = new URL(path, "https://app.example");
    assert.deepEqual(parseRoute(url.pathname, url.search), route);
    const q = Object.fromEntries(url.searchParams);
    delete q.id;
    assert.equal(sitePath(route.site ?? null, q), path);
  });
}

test("sites", () => {
  assert.deepEqual(parseRoute("/"), { name: "sites" });
  assert.deepEqual(parseRoute("/index.html"), { name: "sites" });
});

test("site", () => {
  for (const p of ["/site/", "/site", "/site/index.html"]) {
    assert.deepEqual(parseRoute(p, "?id=x"), { name: "site", site: "x" }, p);
    assert.deepEqual(parseRoute(p, "?canister=c&id=x&range=7d"), { name: "site", site: "x" }, p);
  }
});

test("site without a valid id is unknown", () => {
  for (const search of ["", "?id=", "?id=Bad_ID", "?site=x", `?id=${"a".repeat(65)}`]) {
    assert.deepEqual(parseRoute("/site/", search), { name: "unknown" }, search);
  }
});

test("legacy /sites paths", () => {
  assert.deepEqual(parseRoute("/sites"), { name: "legacy", to: "/" });
  assert.deepEqual(parseRoute("/sites/"), { name: "legacy", to: "/" });
  assert.deepEqual(parseRoute("/sites/index.html"), { name: "legacy", to: "/" });
  assert.deepEqual(parseRoute("/sites/a-b"), { name: "legacy", to: "/site/?id=a-b" });
  assert.deepEqual(parseRoute("/sites/a-b/", "?range=7d"), { name: "legacy", to: "/site/?id=a-b&range=7d" });
  assert.deepEqual(parseRoute("/sites/Bad_ID", "?range=7d"), { name: "legacy", to: "/?range=7d" });
});

test("unknown", () => {
  for (const p of ["/sites/a/b", "/foo", "/settings", "/site/x"]) {
    assert.deepEqual(parseRoute(p, "?id=x"), { name: "unknown" }, p);
  }
});

test("sitePath", () => {
  assert.equal(sitePath(null), "/");
  assert.equal(sitePath(null, { canister: "c" }), "/?canister=c");
  assert.equal(sitePath("a"), "/site/?id=a");
  assert.equal(
    sitePath("a", { canister: "rrkah-fqaaa-aaaaa-aaaaq-cai", range: "7d" }),
    "/site/?id=a&canister=rrkah-fqaaa-aaaaa-aaaaq-cai&range=7d",
  );
  assert.equal(
    sitePath("a", { tz: "utc", metric: "views", range: "custom", from: "2026-03-01", to: "2026-03-02", canister: "c" }),
    "/site/?id=a&canister=c&range=custom&from=2026-03-01&to=2026-03-02&metric=views&tz=utc",
  );
  assert.equal(sitePath(null, { tz: "local", from: "x", to: "y" }), "/");
});

test("settingsPath", () => {
  for (const c of [undefined, null, ""]) assert.equal(settingsPath(c), "/settings/");
  assert.equal(settingsPath("rrkah-fqaaa-aaaaa-aaaaq-cai"), "/settings/?canister=rrkah-fqaaa-aaaaa-aaaaq-cai");
  assert.equal(settingsPath("a b"), "/settings/?canister=a%20b");
});

const legacy = JSON.parse(readFileSync(new URL("./fixtures/legacy-sites.json", import.meta.url), "utf8"));

test("legacy-sites fixture: legacySitesTarget writes it and parseRoute reads it", () => {
  assert.ok(legacy.length >= 8);
  for (const { from, to } of legacy) {
    const u = new URL(from, "https://app.example");
    assert.equal(legacySitesTarget(u.pathname, u.search), to, from);
    assert.deepEqual(parseRoute(u.pathname, u.search), { name: "legacy", to }, from);
    const t = new URL(to, "https://app.example");
    const id = t.searchParams.get("id");
    assert.deepEqual(parseRoute(t.pathname, t.search), id ? { name: "site", site: id } : { name: "sites" }, to);
  }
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
    assert.deepEqual(parseRoute(url.pathname, url.search), { name: "site", site: row.site });
    assert.equal(url.origin, row.origin);
    assert.equal(url.searchParams.get("canister"), row.canister);
  }
});

test("sitePath writes day last and noteHref builds the note link", async () => {
  const { noteHref } = await import("./routes.js");
  assert.equal(sitePath("a", { range: "note", day: 5, metric: "views" }), "/site/?id=a&range=note&metric=views&day=5");
  assert.equal(sitePath("a", { day: null }), "/site/?id=a");
  assert.equal(noteHref("a", 0), "/site/?id=a&range=note&day=0");
  assert.equal(noteHref("a", 9, { canister: "aaaaa-aa" }), "/site/?id=a&canister=aaaaa-aa&range=note&day=9");
});
