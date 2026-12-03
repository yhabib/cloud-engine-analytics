import test from "node:test";
import assert from "node:assert/strict";
import { renderSiteList } from "./site-list.js";

test("one link per site to its page", () => {
  const html = renderSiteList({ sites: ["a", "my-site"] });
  assert.match(html, /<a class="site-list__link" href="\/sites\/a">a<\/a>/);
  assert.match(html, /<a class="site-list__link" href="\/sites\/my-site">my-site<\/a>/);
  assert.equal((html.match(/<li>/g) || []).length, 2);
});

test("range, metric and canister are carried when given", () => {
  const html = renderSiteList({ sites: ["a"], range: "7d", metric: "views", canister: "aaaaa-aa" });
  assert.ok(html.includes('href="/sites/a?canister=aaaaa-aa&amp;range=7d&amp;metric=views"'));
});

test("ids are escaped", () => {
  const html = renderSiteList({ sites: ['<b>"'] });
  assert.doesNotMatch(html, /<b>/);
});
