import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "./build.mjs";
import { readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";
import { startTags, visibleText } from "@cloud-engine-analytics/shared/html-helpers.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, "settings.html"), "utf8");
const tags = startTags(html);
const mainSrc = readFileSync(join(here, "settings", "main.ts"), "utf8");
const mainIds = [...new Set([...mainSrc.matchAll(/\$\("([\w-]+)"\)/g)].map((m) => m[1]))];

test("has the canister meta", () => {
  const meta = tags.find((t) => t.name === "meta" && t.attrs.name === "analytics-canister-id");
  assert.equal(meta?.attrs.content, "%ANALYTICS_ID%");
});

test("links the stylesheet, the favicon and loads the bundle as a module", () => {
  const sheet = tags.find((t) => t.name === "link" && t.attrs.rel === "stylesheet");
  assert.equal(sheet?.attrs.href, "/styles.css");
  const icon = tags.find((t) => t.name === "link" && t.attrs.rel === "icon");
  assert.equal(icon?.attrs.href, "/icon.svg");
  const script = tags.find((t) => t.name === "script" && t.attrs.src);
  assert.equal(script?.attrs.src, "/settings.js");
  assert.equal(script.attrs.type, "module");
});

test("has no tracker script and no inline style; the only inline script is the theme one", () => {
  assert.equal(html.match(/<!-- shell:theme -->/g).length, 1);
  const sheetAt = html.search(/<link\b[^>]*rel="stylesheet"/);
  assert.ok(sheetAt > 0 && html.indexOf("<!-- shell:theme -->") < sheetAt);
  assert.equal(tags.filter((t) => t.name === "script" && !t.attrs.src).length, 0);
  assert.doesNotMatch(html, /tracker/);
  assert.equal(tags.filter((t) => t.name === "style").length, 0);
  assert.equal(tags.filter((t) => "style" in t.attrs).length, 0);
});

test("uses the dashboard shell in source: body.dash, app-header inside .dash-sky, no old header", () => {
  assert.equal(tags.find((t) => t.name === "body").attrs.class, "dash");
  assert.equal(html.match(/<!-- shell:app-header settings -->/g).length, 1);
  const skyStart = html.indexOf('<div class="dash-sky">');
  const mainStart = html.indexOf("<main");
  const markerAt = html.indexOf("<!-- shell:app-header settings -->");
  assert.ok(skyStart >= 0 && skyStart < markerAt && markerAt < mainStart);
  assert.ok(html.indexOf('<div class="dash-wrap">', skyStart) < markerAt);
  assert.ok(markerAt < html.indexOf('id="message"'));
  assert.doesNotMatch(html, /shell:header/);
  assert.doesNotMatch(html, /dashboard-header/);
  assert.ok(!tags.some((t) => t.name === "header"));
  const mainClasses = new Set((tags.find((t) => t.name === "main")?.attrs.class ?? "").split(/\s+/));
  for (const c of ["dash-wrap", "dash-main", "settings-main"]) assert.ok(mainClasses.has(c), c);
});

test("has the three hidden sections in order", () => {
  const sections = tags.filter((t) => t.name === "section");
  assert.equal(sections.length, 3);
  assert.deepEqual(
    sections.map((t) => t.attrs.id),
    ["sites-section", "viewers-section", "owners-section"],
  );
  for (const s of sections) assert.ok(s.attrs.hidden);
});

test("has every element settings/main.ts looks up by id, and the shell adds the auth button", () => {
  const ids = new Set(tags.map((t) => t.attrs.id));
  const wanted = mainIds.filter((id) => id !== "auth-button");
  assert.ok(wanted.includes("gate") && wanted.includes("principal") && wanted.includes("message"));
  for (const id of wanted) assert.ok(ids.has(id), id);
  assert.equal(tags.find((t) => t.attrs.id === "message").attrs.role, "status");
  const h1 = tags.find((t) => t.name === "h1");
  assert.equal(h1?.attrs.class, "say-h1");
  assert.equal(visibleText(html.match(/<h1[\s\S]*?<\/h1>/)[0]), "Settings");
  assert.ok(!ids.has("auth-button"));
  assert.ok(!ids.has("dashboard-link"));
});

async function buildSettings() {
  const dir = mkdtempSync(join(tmpdir(), "settings-build-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: "aaaaa-bbbbb-ccccc-ddddd-cai" });
    return readFileSync(join(dir, "settings", "index.html"), "utf8");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const built = await buildSettings();
const bt = startTags(built);

test("built page has the shared app header, nav links, one auth button, no help button and the footer", () => {
  assert.equal(bt.find((t) => t.name === "body").attrs.class, "dash");
  assert.doesNotMatch(built, /shell:/);
  assert.ok(!bt.some((t) => (t.attrs.class ?? "").split(/\s+/).includes("shell-header")));
  assert.equal(bt.filter((t) => t.attrs.id === "auth-button").length, 1);

  const headerMatch = built.match(/<header class="dash-top">[\s\S]*?<\/header>/);
  assert.ok(headerMatch);
  const header = headerMatch[0];
  const ht = startTags(header);
  assert.ok(ht.some((t) => t.attrs.id === "auth-button"));
  assert.ok(!bt.some((t) => t.attrs.id === "help-button"));
  assert.ok(!bt.some((t) => t.attrs.id === "help-panel"));

  const brandMatch = header.match(/<a\b[^>]*class="dash-brand"[^>]*>[\s\S]*?<\/a>/);
  assert.ok(brandMatch);
  const brandTag = startTags(brandMatch[0])[0];
  assert.equal(brandTag.attrs.href, "/");
  assert.ok(brandTag.attrs["data-canister-link"]);
  assert.equal(visibleText(brandMatch[0]), "Analytics");

  const navMatch = header.match(/<nav\b[^>]*class="dash-nav"[^>]*>[\s\S]*?<\/nav>/);
  assert.ok(navMatch);
  const navLinks = [...navMatch[0].matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map((m) => ({
    tag: startTags(m[0])[0],
    text: visibleText(m[0]),
  }));
  assert.deepEqual(
    navLinks.map((l) => l.text),
    ["Dashboard", "Settings", "Docs"],
  );
  assert.equal(navLinks[0].tag.attrs.href, "/");
  assert.ok(navLinks[0].tag.attrs["data-canister-link"]);
  assert.equal(navLinks[0].tag.attrs["aria-current"], undefined);

  assert.equal(navLinks[1].tag.attrs.href, "/settings/");
  assert.ok(navLinks[1].tag.attrs["data-canister-link"]);
  assert.equal(navLinks[1].tag.attrs["aria-current"], "page");

  assert.match(navLinks[2].tag.attrs.href, /\/docs\/|#readme$/);
  assert.equal(navLinks[2].tag.attrs["data-canister-link"], undefined);
  assert.equal(navLinks[2].tag.attrs["aria-current"], undefined);

  assert.ok(bt.some((t) => t.name === "footer" && t.attrs.class === "shell-footer"));
});

test("built page has every id that settings/main.ts looks up", () => {
  const present = new Set(bt.map((t) => t.attrs.id).filter(Boolean));
  assert.ok(mainIds.includes("auth-button"));
  for (const id of mainIds) assert.ok(present.has(id), id);
});

test("settings.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("settings");
  const tokens = tokenNames();
  for (const v of usedVars(css)) assert.ok(tokens.has(v), v);
  assert.equal(hasRawColor(css), false);
});
