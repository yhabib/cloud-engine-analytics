import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderPreview, renderPreviewLoading, renderPreviewUnavailable } from "./render.js";
import { readStyle, tokenNames, usedVars, hasRawColor } from "../css-helpers.mjs";
import { build, trackerFile } from "../build.mjs";

const stats = { from: 100, to: 129, total: { views: 1234, sessions: 56, visitors: 7 }, days: [{ day: 129, views: 3, sessions: 2, visitors: 1 }] };

test("renderPreview shows labels, formatted totals, chart, legend and link", () => {
  const html = renderPreview(stats, { canisterId: "aaaaa-bbbbb-ccccc-ddddd-cai", site: "landing" });
  for (const l of ["Page views", "Sessions", "Visitors"]) assert.ok(html.includes(l));
  assert.ok(html.includes(">1,234<"));
  assert.equal(html.split('<svg class="chart"').length - 1, 1);
  assert.ok(html.includes("dashboard__legend-item"));
  assert.ok(html.includes("This page, last 30 days"));
  assert.ok(html.includes('href="/dashboard.html?canister=aaaaa-bbbbb-ccccc-ddddd-cai&amp;site=landing"'));
});

test("renderPreview escapes the link values", () => {
  const html = renderPreview(stats, { canisterId: '"><x>', site: "a b" });
  assert.ok(!html.includes("<x>"));
  assert.ok(html.includes("site=a%20b"));
});

test("renderPreview with empty days still renders a chart", () => {
  const html = renderPreview({ from: 100, to: 129, total: {}, days: [] }, { canisterId: "x", site: "y" });
  assert.equal(html.split('<svg class="chart"').length - 1, 1);
});

test("loading and unavailable states", () => {
  assert.match(renderPreviewLoading(), /role="status"[^>]*>Loading the live stats…/);
  assert.match(renderPreviewUnavailable(), /The live stats are not available right now\./);
});

test("preview.css uses only tokens and no raw colour", () => {
  const css = readStyle("preview");
  const tokens = tokenNames();
  for (const v of usedVars(css)) assert.ok(tokens.has(v), v);
  assert.equal(hasRawColor(css), false);
});

test("build outputs preview.js", { skip: !existsSync(trackerFile) }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "preview-"));
  try {
    await build(dir, {});
    assert.ok(existsSync(join(dir, "preview.js")));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
