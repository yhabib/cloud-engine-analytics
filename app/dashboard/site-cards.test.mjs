import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cssRules, hasRawColor, readStyle } from "../css-helpers.mjs";
import { parseRoute } from "@cloud-engine-analytics/shared/routes.js";
import {
  addSiteHref,
  renderSitesHeader as renderSitesHeaderHtml,
  renderSiteGrid as renderSiteGridHtml,
  renderSitesLoading as renderSitesLoadingHtml,
} from "./site-cards.js";
const renderSitesHeader = (...args) => String(renderSitesHeaderHtml(...args));
const renderSiteGrid = (...args) => String(renderSiteGridHtml(...args));
const renderSitesLoading = (...args) => String(renderSitesLoadingHtml(...args));

const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const metric = (v, p = 0) => ({ value: v, previous: p, change: 0 });
const ALL = {
  series: new Array(24).fill(1),
  visitors: { value: 1234, previous: 1, change: 25 },
  sessions: { value: 2500, previous: 1, change: -10 },
  views: { value: 7, previous: 7, change: 0 },
  viewsPerSession: metric(1.8),
};
const site = (id, visitors = 5, change = 0) => ({
  site: id,
  series: new Array(24).fill(0),
  visitors,
  previousVisitors: 0,
  change,
});

test("card hrefs parse as site routes and carry given parameters only", () => {
  const html = renderSiteGrid({ sites: [site("a"), site("my-site")], all: null, query: "" });
  const hrefs = [...html.matchAll(/class="site-card" data-site-card="([^"]+)" href="([^"]+)"/g)];
  assert.equal(hrefs.length, 2);
  for (const [, id, href] of hrefs) {
    assert.deepEqual(
      parseRoute(...(({ pathname, search }) => [pathname, search])(new URL(href.replaceAll("&amp;", "&"), "http://x"))),
      {
        name: "site",
        site: id,
      },
    );
    assert.equal(href, `/site/?id=${id}`);
  }
  const full = renderSiteGrid({
    sites: [site("a")],
    all: null,
    query: "",
    link: { canister: "aaaaa-aa", range: "7d", metric: "views" },
  });
  assert.ok(full.includes('href="/site/?id=a&amp;canister=aaaaa-aa&amp;range=7d&amp;metric=views"'));
});

test("search field has a visible label and no aria-label", () => {
  const html = renderSitesHeader({ query: "", sort: "visitors", owner: false });
  assert.ok(html.includes('<label class="sites-head__label" for="site-search">Search sites</label>'));
  assert.match(html, /<input[^>]*id="site-search"/);
  assert.ok(!html.includes("aria-label"));
});

test("a single site hides label, search and sort but keeps the action", () => {
  const owner = renderSitesHeader({ owner: true, canister: "aaaaa-aa", single: true });
  assert.ok(
    !owner.includes("data-site-search") && !owner.includes("data-site-sort") && !owner.includes("sites-head__label"),
  );
  assert.ok(owner.includes("data-add-site"));
  assert.ok(renderSitesHeader({ single: true }).includes('data-action="sign-in"'));
});

test("addSiteHref matches the contract fixture", () => {
  const rows = JSON.parse(read("../settings/fixtures/add-site-links.json"));
  for (const { canister, href } of rows) assert.equal(addSiteHref(canister ?? undefined), href);
});

test("owners get Add site, others Sign in", () => {
  const owner = renderSitesHeader({ query: "", sort: "visitors", owner: true, canister: "aaaaa-aa" });
  assert.ok(owner.includes('data-add-site href="/settings/?canister=aaaaa-aa#add-site"'));
  assert.ok(!owner.includes('data-action="sign-in"'));
  const guest = renderSitesHeader({ query: "x", sort: "name", owner: false });
  assert.ok(guest.includes('data-action="sign-in"'));
  assert.ok(!guest.includes("data-add-site"));
  assert.match(guest, /data-site-sort[^>]*>.*Name/);
  assert.match(guest, /placeholder="Press \/ to search"/);
});

test("All sites card is first when given, absent for null", () => {
  const html = renderSiteGrid({ sites: [site("a")], all: ALL, query: "" });
  assert.ok(html.indexOf("data-all-sites") < html.indexOf("data-site-card"));
  for (const t of [
    "All sites",
    "Visitors",
    "Sessions",
    "Page views",
    "Views per session",
    "1.2k",
    "2.5k",
    ">7<",
    "1.8",
  ])
    assert.ok(html.includes(t), t);
  for (const old of ["Unique", "visits", "Total ", "per visit"]) assert.ok(!html.includes(old), `unexpected ${old}`);
  assert.ok(!renderSiteGrid({ sites: [site("a")], all: null, query: "" }).includes("data-all-sites"));
});

test("visitor counts and labels", () => {
  const one = renderSiteGrid({ sites: [site("a", 1)], all: null, query: "" });
  assert.match(one, />1</);
  assert.ok(one.includes("visitor in last 24h"));
  assert.ok(renderSiteGrid({ sites: [site("a", 1400)], all: null, query: "" }).includes(">1.4k<"));
});

test("change direction and accessible text", () => {
  const html = renderSiteGrid({ sites: [site("a", 1, 25), site("b", 1, -10), site("c", 1, 0)], all: null, query: "" });
  assert.ok(
    html.includes('data-change="up"') && html.includes('data-change="down"') && html.includes('data-change="flat"'),
  );
  assert.ok(html.includes("up 25% from the 24 hours before"));
  assert.ok(html.includes("down 10% from the 24 hours before"));
});

test("no-match line only for empty list with a query; escaping", () => {
  assert.ok(renderSiteGrid({ sites: [], all: null, query: "zz" }).includes("data-site-none"));
  assert.ok(!renderSiteGrid({ sites: [], all: null, query: "" }).includes("data-site-none"));
  assert.ok(!renderSiteGrid({ sites: [site("a")], all: null, query: "zz" }).includes("data-site-none"));
  const evil = '<img src=x>"';
  assert.ok(!renderSiteGrid({ sites: [site(evil)], all: null, query: "" }).includes("<img"));
  assert.ok(!renderSitesHeader({ query: evil, sort: "visitors", owner: false }).includes("<img"));
  assert.ok(!renderSitesLoading({ ids: [evil] }).includes("<img"));
});

test("loading placeholders", () => {
  const count = (h) => (h.match(/data-site-placeholder=/g) || []).length;
  const two = renderSitesLoading({ ids: ["a", "b"] });
  assert.equal(count(two), 2);
  assert.ok(two.includes("data-all-sites-placeholder"));
  assert.ok(two.includes("data-site-grid"));
  const one = renderSitesLoading({ ids: ["a"] });
  assert.equal(count(one), 1);
  assert.ok(!one.includes("data-all-sites-placeholder"));
  assert.ok(one.includes('aria-busy="true"'));
});

test("sites.css breakpoints and no raw colours; tokens declared in both blocks", () => {
  const css = read("../styles/sites.css");
  const grid = (media) => cssRules(css).find((r) => r.media === media && r.selectors.includes(".site-grid"));
  assert.match(grid("(max-width: 899px)")?.decls["grid-template-columns"], /^repeat\(2,/);
  assert.match(grid("(max-width: 599px)")?.decls["grid-template-columns"], /^repeat\(1,/);
  assert.equal(hasRawColor(css), false);
  const rules = cssRules(readStyle("tokens"));
  const light = rules.filter((r) => r.selectors.includes(":root"));
  const dark = rules.filter((r) => r.selectors.includes(':root[data-theme="dark"]'));
  for (const group of [light, dark])
    for (const n of ["--dash-up", "--dash-down"])
      assert.ok(
        group.some((r) => n in r.decls),
        n,
      );
});

test("a null change renders as new, not a percentage", () => {
  const html = renderSiteGrid({ sites: [site("a", 5, null)], all: null, query: "" });
  assert.ok(html.includes('data-change="new"'));
  assert.ok(html.includes(">new<"));
  assert.ok(html.includes("new, no data in the 24 hours before"));
  assert.ok(!html.includes("100%"));
  assert.ok(!html.includes("up "));
  const n = { value: 3, previous: 0, change: null };
  const all = renderSiteGrid({
    sites: [],
    all: { series: new Array(24).fill(0), visitors: n, sessions: n, views: n, viewsPerSession: n },
    query: "",
  });
  assert.equal(all.split('data-change="new"').length - 1, 4);
});

test("silent sites get the Tracker silent flag, others and All sites do not", () => {
  const html = renderSiteGrid({
    sites: [{ ...site("quiet"), silent: true }, { ...site("busy"), silent: false }, site("plain")],
    all: ALL,
    query: "",
  });
  const cards = Object.fromEntries(
    [...html.matchAll(/<a class="site-card" data-site-card="([^"]+)"[\s\S]*?<\/a>/g)].map((m) => [m[1], m[0]]),
  );
  assert.ok(cards.quiet.includes("data-tracker-silent"));
  assert.ok(cards.quiet.includes("data-silent-flag"));
  assert.ok(cards.quiet.includes(">Tracker silent</span>"));
  for (const id of ["busy", "plain"]) {
    assert.ok(!cards[id].includes("data-tracker-silent"));
    assert.ok(!cards[id].includes("data-silent-flag"));
    assert.ok(!cards[id].includes("Tracker silent"));
  }
  const all = html.match(/<section class="site-card all-sites"[\s\S]*?<\/section>/)[0];
  assert.ok(!all.includes("Tracker silent") && !all.includes("data-silent-flag"));
  assert.equal(html.match(/class="site-card" data-site-card="quiet" href="\/site\/\?id=quiet"/)?.length, 1);
});
