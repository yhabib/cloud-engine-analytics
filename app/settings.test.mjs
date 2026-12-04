import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "./build.mjs";
import { readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";
import { startTags } from "./html-helpers.mjs";

const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "settings.html"), "utf8");
const tags = startTags(html);

test("has the canister meta", () => {
  const meta = tags.find((t) => t.name === "meta" && t.attrs.name === "analytics-canister-id");
  assert.equal(meta?.attrs.content, "%ANALYTICS_ID%");
});

test("has no tracker script and no inline style; the only inline script is the theme one", () => {
  assert.equal(html.match(/<!-- shell:theme -->/g).length, 1);
  assert.equal(tags.filter((t) => t.name === "script" && !t.attrs.src).length, 0);
  assert.doesNotMatch(html, /tracker/);
  assert.equal(tags.filter((t) => t.name === "style").length, 0);
  assert.equal(tags.filter((t) => "style" in t.attrs).length, 0);
});

test("has the two hidden sections in order", () => {
  const sections = tags.filter((t) => t.name === "section");
  assert.deepEqual(
    sections.map((t) => t.attrs.id),
    ["sites-section", "owners-section"],
  );
  for (const s of sections) assert.ok(s.attrs.hidden);
});

test("has no auth button or dashboard link of its own; the shell adds them", () => {
  const ids = new Set(tags.map((t) => t.attrs.id));
  assert.ok(!ids.has("auth-button"));
  assert.ok(!ids.has("dashboard-link"));
});

test("built page has the shared header with sign-in, dashboard link and footer", async () => {
  const dir = mkdtempSync(join(tmpdir(), "settings-build-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: "aaaaa-bbbbb-ccccc-ddddd-cai" });
    const out = readFileSync(join(dir, "settings", "index.html"), "utf8");
    const bt = startTags(out);
    assert.equal(bt.filter((t) => t.attrs.id === "auth-button").length, 1);
    const header = out.match(/<header class="shell-header">[\s\S]*?<\/header>/)[0];
    assert.ok(startTags(header).some((t) => t.attrs.id === "auth-button"));
    assert.ok(bt.some((t) => t.name === "a" && t.attrs.href === "/sites" && t.attrs["data-canister-link"]));
    assert.ok(bt.some((t) => t.name === "footer" && t.attrs.class === "shell-footer"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("settings.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("settings");
  const tokens = tokenNames();
  for (const v of usedVars(css)) assert.ok(tokens.has(v), v);
  assert.equal(hasRawColor(css), false);
});
