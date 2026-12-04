import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { hasRawColor, readStyle, tokenNames, usedVars } from "../css-helpers.mjs";
import { isStale, STALE_CLASS, STALE_IDS } from "./stale.js";

test("a pending load with the same rendered stats is stale", () => {
  const stats = {};
  const prev = { stats };
  const pending = { loading: true, stats };

  assert.equal(isStale(prev, pending), true);
  assert.equal(isStale(null, pending), false);
  assert.equal(isStale({ stats: null }, { loading: true, stats: null }), false);
  assert.equal(isStale(prev, { loading: false, stats }), false);
  assert.equal(isStale(prev, { loading: true, stats: {} }), false);
});

test("stale targets are the dashboard elements that retain report content", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.deepEqual(STALE_IDS, ["change", "metrics", "plot", "axis", "chart-caption", "report"]);
  assert.ok(Object.isFrozen(STALE_IDS));
  for (const id of STALE_IDS) assert.ok(html.includes(`id="${id}"`), `Missing #${id}`);
});

test("stale styles dim the report and respect reduced motion", () => {
  const css = readStyle("dashboard");
  assert.equal(STALE_CLASS, "is-stale");
  const rule = css.match(/\.is-stale\s*\{([^}]+)\}/)?.[1];
  assert.ok(rule);
  assert.match(rule, /opacity:\s*0\.5;/);
  assert.match(rule, /pointer-events:\s*none;/);
  assert.match(rule, /transition:\s*opacity 150ms var\(--ease-out\);/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{\s*\.is-stale\s*\{\s*transition:\s*none;/);
  const tokens = tokenNames();
  for (const name of usedVars(rule)) assert.ok(tokens.has(name), `Unknown token ${name}`);
  assert.equal(hasRawColor(rule), false);
});
