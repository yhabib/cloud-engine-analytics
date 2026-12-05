import test from "node:test";
import assert from "node:assert/strict";
import { renderSparkline } from "./sparkline.js";
import { isHtml } from "@cloud-engine-analytics/shared/ui/html.ts";
import { readStyle, hasRawColor } from "../css-helpers.mjs";

const pathD = (svg, cls) => String(svg).match(new RegExp(`class="sparkline__${cls}" d="([^"]*)"`))[1];
const points = (d) => [...d.matchAll(/[ML]([\d.]+) ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

const series = Array.from({ length: 24 }, (_, i) => i);

test("24 values give 24 points in each path", () => {
  const svg = renderSparkline(series);
  const line = points(pathD(svg, "line"));
  assert.equal(line.length, 24);
  assert.equal(line[0][0], 0);
  assert.equal(line[23][0], 240);
  // area: line points plus two bottom corners
  assert.equal(points(pathD(svg, "area")).length, 26);
});

test("largest value at y=2, zero at y=46", () => {
  const line = points(pathD(renderSparkline(series), "line"));
  assert.equal(line[23][1], 2);
  assert.equal(line[0][1], 46);
});

test("area closes down to y=48 at both ends", () => {
  const area = points(pathD(renderSparkline(series), "area"));
  assert.deepEqual(area.at(-2), [240, 48]);
  assert.deepEqual(area.at(-1), [0, 48]);
});

test("all zero is flat at the bottom", () => {
  const line = points(pathD(renderSparkline(new Array(24).fill(0)), "line"));
  assert.ok(line.every(([, y]) => y === 46));
});

test("single value and empty list do not throw", () => {
  const one = points(pathD(renderSparkline([5]), "line"));
  assert.deepEqual(one, [
    [0, 2],
    [240, 2],
  ]);
  const none = points(pathD(renderSparkline([]), "line"));
  assert.deepEqual(none, [
    [0, 46],
    [240, 46],
  ]);
});

test("negative, NaN and missing values count as 0", () => {
  const line = points(pathD(renderSparkline([-3, NaN, undefined, 4]), "line"));
  assert.deepEqual(
    line.map(([, y]) => y),
    [46, 46, 46, 2],
  );
});

test("coordinates have at most 2 decimals", () => {
  const svg = String(renderSparkline([1, 2, 3, 7, 1, 1, 1]));
  assert.ok(!/\d\.\d{3}/.test(svg));
});

test("svg markup", () => {
  const svg = String(renderSparkline(series));
  assert.ok(
    svg.startsWith(
      '<svg class="sparkline" viewBox="0 0 240 48" preserveAspectRatio="none" aria-hidden="true" focusable="false">',
    ),
  );
  assert.ok(svg.indexOf("sparkline__area") < svg.indexOf("sparkline__line"));
  for (const bad of ["<text", "<line", "<circle"]) assert.ok(!svg.includes(bad));
});

test("css uses the bar token and no raw colour", () => {
  const css = readStyle("sparkline");
  assert.ok(css.includes("var(--dash-bar)"));
  assert.ok(!hasRawColor(css));
});

test("renderSparkline returns Html", () => {
  assert.ok(isHtml(renderSparkline(series)));
  assert.ok(isHtml(renderSparkline([])));
});

test("hostile input is not reflected, values are numbers", () => {
  const svg = String(renderSparkline(["<img src=x onerror=alert(1)>", 3]));
  assert.ok(!svg.includes("<img"));
});
