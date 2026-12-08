import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isHtml } from "@cloud-engine-analytics/shared/ui/html.ts";
import { renderChart, renderPreview, renderSentence, renderDaySentence, barPercents, dailyVisitors } from "./render.ts";
import { readStyle, tokenNames, usedVars, hasRawColor } from "../css-helpers.ts";
import { build, trackerFile } from "../build.ts";

const stats = {
  from: 100,
  to: 129,
  total: { visitors: 1225 },
  days: [
    { day: 129, visitors: 8 },
    { day: 100, visitors: 4 },
  ],
};

test("sentence plural, singular and grouping", () => {
  assert.equal(String(renderSentence(1225)), "This page had <b>1,225 visitors</b> in the last 30 days.");
  assert.equal(String(renderSentence(1)), "This page had <b>1 visitor</b> in the last 30 days.");
});

test("day sentence", () => {
  // day 20790 is Thursday, 2026-12-03
  assert.equal(String(renderDaySentence(52, 20790)), "This page had <b>52 visitors</b> on Thursday, Dec 3.");
  assert.match(String(renderDaySentence(1, 20790)), /<b>1 visitor<\/b>/);
});

test("bars: 30, missing days 0, heights relative to the max", () => {
  const v = dailyVisitors(stats);
  assert.equal(v.length, 30);
  assert.equal(v[0], 4);
  assert.equal(v[29], 8);
  assert.equal(v[5], 0);
  const p = barPercents(v);
  assert.equal(p[29], 100);
  assert.equal(p[0], 50);
  assert.equal(p[5], 0);
  const html = String(renderPreview(stats));
  assert.equal(html.split('class="land-traffic-bar"').length - 1, 30);
  assert.ok(html.includes('style="height:100%"'));
  assert.ok(html.includes('style="height:50%"'));
});

test("markup attributes", () => {
  const html = String(renderPreview(stats));
  assert.ok(html.includes('aria-live="polite"'));
  assert.ok(
    html.includes(
      'tabindex="0" role="img" aria-label="Visitors of this page for each day. Use the arrow keys to read a day."',
    ),
  );
});

test("outside values are escaped", () => {
  assert.ok(!String(renderSentence("<x>")).includes("<x>"));
  assert.ok(!String(renderDaySentence(1, "<x>")).includes("<x>"));
});

test("render functions return an Html", () => {
  for (const r of [renderSentence(1), renderDaySentence(1, 20790), renderChart([1, 2]), renderPreview(stats)])
    assert.ok(isHtml(r));
});

test("preview.css uses only tokens and no raw colour", () => {
  const css = readStyle("preview");
  const tokens = tokenNames();
  // --i is the index of a bar, set inline on each bar by the markup; it is no token.
  for (const v of usedVars(css)) assert.ok(v === "--i" || tokens.has(v), v);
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
