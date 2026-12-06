import { expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { isoOfDay } from "./range.ts";
import { legacySitesTarget, parseRoute, settingsPath, sitePath } from "./routes.ts";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/routes.json", import.meta.url), "utf8"));

for (const { path, route } of fixture) {
  if (route === null) continue;
  test(`fixture ${path}`, () => {
    const url = new URL(path, "https://app.example");
    expect(parseRoute(url.pathname, url.search)).toStrictEqual(route);
    const q = Object.fromEntries(url.searchParams);
    delete q.id;
    expect(sitePath(route.site ?? null, q)).toBe(path);
  });
}

test("sites", () => {
  expect(parseRoute("/")).toStrictEqual({ name: "sites" });
  expect(parseRoute("/index.html")).toStrictEqual({ name: "sites" });
});

test("site", () => {
  for (const p of ["/site/", "/site", "/site/index.html"]) {
    expect(parseRoute(p, "?id=x"), p).toStrictEqual({ name: "site", site: "x" });
    expect(parseRoute(p, "?canister=c&id=x&range=7d"), p).toStrictEqual({ name: "site", site: "x" });
  }
});

test("site without a valid id is unknown", () => {
  for (const search of ["", "?id=", "?id=Bad_ID", "?site=x", `?id=${"a".repeat(65)}`]) {
    expect(parseRoute("/site/", search), search).toStrictEqual({ name: "unknown" });
  }
});

test("legacy /sites paths", () => {
  expect(parseRoute("/sites")).toStrictEqual({ name: "legacy", to: "/" });
  expect(parseRoute("/sites/")).toStrictEqual({ name: "legacy", to: "/" });
  expect(parseRoute("/sites/index.html")).toStrictEqual({ name: "legacy", to: "/" });
  expect(parseRoute("/sites/a-b")).toStrictEqual({ name: "legacy", to: "/site/?id=a-b" });
  expect(parseRoute("/sites/a-b/", "?range=7d")).toStrictEqual({ name: "legacy", to: "/site/?id=a-b&range=7d" });
  expect(parseRoute("/sites/Bad_ID", "?range=7d")).toStrictEqual({ name: "legacy", to: "/?range=7d" });
});

test("unknown", () => {
  for (const p of ["/sites/a/b", "/foo", "/settings", "/site/x"]) {
    expect(parseRoute(p, "?id=x"), p).toStrictEqual({ name: "unknown" });
  }
});

test("sitePath", () => {
  expect(sitePath(null)).toBe("/");
  expect(sitePath(null, { canister: "c" })).toBe("/?canister=c");
  expect(sitePath("a")).toBe("/site/?id=a");
  expect(sitePath("a", { canister: "rrkah-fqaaa-aaaaa-aaaaq-cai", range: "7d" })).toBe(
    "/site/?id=a&canister=rrkah-fqaaa-aaaaa-aaaaq-cai&range=7d",
  );
  expect(
    sitePath("a", { tz: "utc", metric: "views", range: "custom", from: "2026-03-01", to: "2026-03-02", canister: "c" }),
  ).toBe("/site/?id=a&canister=c&range=custom&from=2026-03-01&to=2026-03-02&metric=views&tz=utc");
  expect(sitePath(null, { tz: "local", from: "x", to: "y" })).toBe("/");
});

test("settingsPath", () => {
  for (const c of [undefined, null, ""]) expect(settingsPath(c)).toBe("/settings/");
  expect(settingsPath("rrkah-fqaaa-aaaaa-aaaaq-cai")).toBe("/settings/?canister=rrkah-fqaaa-aaaaa-aaaaq-cai");
  expect(settingsPath("a b")).toBe("/settings/?canister=a%20b");
});

const legacy = JSON.parse(readFileSync(new URL("./fixtures/legacy-sites.json", import.meta.url), "utf8"));

test("legacy-sites fixture: legacySitesTarget writes it and parseRoute reads it", () => {
  expect(legacy.length >= 8).toBeTruthy();
  for (const { from, to } of legacy) {
    const u = new URL(from, "https://app.example");
    expect(legacySitesTarget(u.pathname, u.search), from).toBe(to);
    expect(parseRoute(u.pathname, u.search), from).toStrictEqual({ name: "legacy", to });
    const t = new URL(to, "https://app.example");
    const id = t.searchParams.get("id");
    expect(parseRoute(t.pathname, t.search), to).toStrictEqual(id ? { name: "site", site: id } : { name: "sites" });
  }
});

const custom = JSON.parse(readFileSync(new URL("./fixtures/custom-range.json", import.meta.url), "utf8"));

test("sitePath writes every custom-range fixture entry", () => {
  for (const { path, site, params, parseOnly } of custom) {
    if (parseOnly) continue;
    expect(
      sitePath(site, {
        canister: params.canister ?? undefined,
        range: params.range,
        from: params.from == null ? undefined : isoOfDay(params.from),
        to: params.to == null ? undefined : isoOfDay(params.to),
        metric: params.metric,
        tz: params.tz,
      }),
    ).toBe(path);
  }
});

const shareLinks = JSON.parse(
  readFileSync(new URL("../app/src/lib/fixtures/share-links.json", import.meta.url), "utf8"),
);

test("parseRoute reads every share-links fixture entry", () => {
  for (const row of shareLinks) {
    const url = new URL(row.url);
    expect(parseRoute(url.pathname, url.search)).toStrictEqual({ name: "site", site: row.site });
    expect(url.origin).toBe(row.origin);
    expect(url.searchParams.get("canister")).toBe(row.canister);
  }
});

test("sitePath writes day last and noteHref builds the note link", async () => {
  const { noteHref } = await import("./routes.ts");
  expect(sitePath("a", { range: "note", day: 5, metric: "views" })).toBe("/site/?id=a&range=note&metric=views&day=5");
  expect(sitePath("a", { day: null })).toBe("/site/?id=a");
  expect(noteHref("a", 0)).toBe("/site/?id=a&range=note&day=0");
  expect(noteHref("a", 9, { canister: "aaaaa-aa" })).toBe("/site/?id=a&canister=aaaaa-aa&range=note&day=9");
});
