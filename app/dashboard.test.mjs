import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { readStyle, tokenNames, usedVars, hasRawColor, cssRules } from "./css-helpers.mjs";
import { startTags } from "./html-helpers.mjs";
import { build } from "./build.mjs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, "index.html"), "utf8");
const tags = startTags(html);

const find = (list, id) => list.find((t) => t.attrs.id === id);
const indexOfId = (list, id) => list.findIndex((t) => t.attrs.id === id);
const idsIn = (list) => new Set(list.map((t) => t.attrs.id).filter(Boolean));

function assertDropped(page) {
  const ids = idsIn(startTags(page));
  for (const id of ["sub", "legend"]) assert.ok(!ids.has(id), id);
  assert.doesNotMatch(page, /here now/);
}

test("links the stylesheet, the favicon and loads the bundle as a module", () => {
  const sheet = tags.find((t) => t.name === "link" && t.attrs.rel === "stylesheet");
  assert.equal(sheet?.attrs.href, "/styles.css");
  const icon = tags.find((t) => t.name === "link" && t.attrs.rel === "icon");
  assert.equal(icon?.attrs.href, "/icon.svg");
  const script = tags.find((t) => t.name === "script" && t.attrs.src);
  assert.equal(script?.attrs.src, "/dashboard.js");
  assert.equal(script.attrs.type, "module");
});

test("body class is dash", () => {
  assert.equal(tags.find((t) => t.name === "body").attrs.class, "dash");
});

test("one theme marker and one theme toggle, the toggle before the help button", () => {
  assert.equal(html.match(/<!-- shell:theme -->/g).length, 1);
  const sheetAt = html.search(/<link\b[^>]*rel="stylesheet"/);
  assert.ok(sheetAt > 0 && html.indexOf("<!-- shell:theme -->") < sheetAt);
  const toggles = tags.filter((t) => t.attrs["data-theme-toggle"]);
  assert.equal(toggles.length, 1);
  assert.equal(toggles[0].name, "button");
  assert.ok(tags.indexOf(toggles[0]) < indexOfId(tags, "help-button"));
});

test("has no tracker script, no inline style and no shell header marker", () => {
  assert.doesNotMatch(html, /tracker/);
  assert.equal(tags.filter((t) => t.name === "style").length, 0);
  assert.equal(tags.filter((t) => "style" in t.attrs).length, 0);
  assert.doesNotMatch(html, /shell:header/);
});

test("has the canister meta, the settings link and the help button", () => {
  const meta = tags.find((t) => t.name === "meta" && t.attrs.name === "analytics-canister-id");
  assert.equal(meta?.attrs.content, "%ANALYTICS_ID%");
  const settings = find(tags, "settings-link");
  assert.equal(settings.attrs.href, "/settings");
  assert.ok(settings.attrs["data-canister-link"]);
  assert.equal(find(tags, "help-button").attrs["aria-label"], "Keyboard shortcuts");
  const current = tags.filter((t) => t.name === "a" && t.attrs["aria-current"] === "page");
  assert.equal(current.length, 1);
  assert.equal(current[0].attrs.href, "/sites");
  const brand = tags.findIndex((t) => t.name === "a" && t.attrs.class === "dash-brand");
  assert.ok(brand >= 0);
  assert.equal(tags[brand].attrs.href, "/sites");
  assert.equal(tags[brand + 1].name, "img");
  assert.equal(tags[brand + 1].attrs.src, "/icon.svg");
});

test("nav toggle controls the nav and comes before it", () => {
  const toggle = find(tags, "nav-toggle");
  assert.equal(toggle.attrs["aria-controls"], "dash-nav");
  assert.equal(toggle.attrs["aria-expanded"], "false");
  const nav = find(tags, "dash-nav");
  assert.equal(nav.name, "nav");
  assert.ok(idsIn(tags).has(toggle.attrs["aria-controls"]));
  assert.ok(indexOfId(tags, "nav-toggle") < indexOfId(tags, "dash-nav"));
});

test("900px media block shows the nav behind the toggle", () => {
  const rules = cssRules(readStyle("dashboard"));
  const small = rules.filter((r) => r.media === "(max-width: 900px)");
  const open = small.find((r) => r.selectors.includes('.dash .dash-nav-toggle[aria-expanded="true"] + .dash-nav'));
  assert.equal(open?.decls.top, "100%");
  assert.equal(small.find((r) => r.selectors.includes(".dash .dash-nav-toggle"))?.decls.display, "inline-flex");
  assert.equal(rules.find((r) => r.media === null && r.selectors.includes(".dash .dash-nav-toggle"))?.decls.display, "none");
});

test("has the upper part, h1, plot, axis and report", () => {
  assert.ok(tags.some((t) => t.attrs.class === "dash-sky"));
  assert.equal(find(tags, "say").name, "h1");
  for (const id of ["plot", "axis", "report"]) assert.ok(find(tags, id), id);
  assert.ok(!tags.some((t) => "aria-live" in t.attrs));
  assert.equal(find(tags, "message").attrs.role, "status");
  assert.ok(indexOfId(tags, "plot") < indexOfId(tags, "axis"));
});

test("has the hidden metric row between the sentence and the plot, and no legend or sub line", () => {
  assert.ok(find(tags, "metrics").attrs.hidden);
  assert.ok(indexOfId(tags, "say") < indexOfId(tags, "metrics"));
  assert.ok(indexOfId(tags, "metrics") < indexOfId(tags, "plot"));
  assertDropped(html);
});

test("built page has one auth button, no shell header, the footer and the settings link", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dashboard-build-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: "aaaaa-bbbbb-ccccc-ddddd-cai" });
    const built = readFileSync(join(dir, "index.html"), "utf8");
    const bt = startTags(built);
    assert.equal(bt.filter((t) => t.attrs.id === "auth-button").length, 1);
    assert.ok(!bt.some((t) => t.attrs.class === "shell-header"));
    assert.ok(bt.some((t) => t.name === "footer" && t.attrs.class === "shell-footer"));
    const settings = find(bt, "settings-link");
    assert.equal(settings.attrs.href, "/settings");
    assert.ok(settings.attrs["data-canister-link"]);
    assert.equal(bt.find((t) => t.name === "body").attrs.class, "dash");
    assert.ok(find(bt, "metrics").attrs.hidden);
    assertDropped(built);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("dashboard.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("dashboard");
  const names = tokenNames();
  for (const v of usedVars(css)) assert.ok(names.has(v), `undeclared ${v}`);
  assert.equal(hasRawColor(css), false);
});

test("dashboard.css themes selection and focus ring", () => {
  const rules = cssRules(readStyle("dashboard"));
  const sel = rules.find((r) => r.selectors.includes(".dash ::selection"));
  assert.match(sel.decls.background ?? sel.decls["background-color"], /var\(--dash-accent\)/);
  assert.match(sel.decls.color, /var\(--dash-on-accent\)/);
  const focus = rules.find((r) => r.selectors.includes(".dash :focus-visible"));
  assert.match(focus.decls.outline, /2px solid var\(--dash-accent\)/);
  assert.equal(focus.decls["outline-offset"], "3px");
});

test("has every element main.js looks up by id", () => {
  const main = readFileSync(join(here, "dashboard", "main.js"), "utf8");
  const wanted = new Set([...main.matchAll(/\$\("([a-z-]+)"\)/g)].map((m) => m[1]));
  assert.ok(wanted.size >= 8);
  const present = idsIn(tags);
  for (const id of wanted) assert.ok(present.has(id), id);
});

test("the hidden #live button follows the h1", () => {
  const live = find(tags, "live");
  assert.equal(live.name, "button");
  assert.ok(live.attrs.hidden);
  assert.ok(indexOfId(tags, "say") < indexOfId(tags, "live"));
});

test("live.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("live");
  const names = tokenNames();
  for (const v of usedVars(css)) assert.ok(names.has(v), `undeclared ${v}`);
  assert.equal(hasRawColor(css), false);
});

test("the hidden #change paragraph sits after #live and before #metrics", () => {
  const change = find(tags, "change");
  assert.equal(change.name, "p");
  assert.ok(change.attrs.hidden);
  assert.ok(indexOfId(tags, "live") < indexOfId(tags, "change"));
  assert.ok(indexOfId(tags, "change") < indexOfId(tags, "metrics"));
});

test("the hidden #chart-caption paragraph sits after #axis and before #report", () => {
  const caption = find(tags, "chart-caption");
  assert.equal(caption.name, "p");
  assert.ok(caption.attrs.hidden);
  assert.ok(indexOfId(tags, "axis") < indexOfId(tags, "chart-caption"));
  assert.ok(indexOfId(tags, "chart-caption") < indexOfId(tags, "report"));
});

test("dashboard.css styles .dash-caption and hides it when [hidden]", () => {
  const css = readStyle("dashboard");
  const rules = cssRules(css);
  assert.ok(rules.some((r) => r.selectors.includes(".dash .dash-caption")));
  const hidden = rules.find((r) => r.selectors.some((s) => s.startsWith(".dash .dash-caption[hidden]")));
  assert.equal(hidden?.decls.display, "none");
  assert.equal(hasRawColor(css), false);
});

test("#report-status is a visually hidden status inside main, before #report", () => {
  const status = find(tags, "report-status");
  assert.equal(status.attrs.class, "visually-hidden");
  assert.equal(status.attrs.role, "status");
  const main = tags.findIndex((t) => t.name === "main");
  assert.ok(main >= 0 && main < tags.indexOf(status));
  assert.ok(tags.indexOf(status) < indexOfId(tags, "report"));
});
