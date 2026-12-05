import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { VIEWBOX, SHAPES } from "./world.js";
import { convert } from "../tools/world.mjs";

test("world.js is small", () => {
  const source = readFileSync(new URL("./world.js", import.meta.url));
  assert.ok(gzipSync(source).length < 60 * 1024);
});

test("VIEWBOX is a viewBox string", () => {
  assert.match(VIEWBOX, /^0 0 \d+(\.\d+)? \d+(\.\d+)?$/);
});

test("SHAPES has valid keys and countries", () => {
  const keys = Object.keys(SHAPES);
  assert.ok(keys.length >= 150);
  for (const key of keys) assert.match(key, /^[A-Z]{2}$/);
  for (const code of ["US", "DE", "FR", "NO", "BR", "IN", "CN", "AU", "ZA", "GB"]) {
    assert.ok(code in SHAPES, code);
  }
  assert.ok(!("AQ" in SHAPES));
  assert.deepEqual(keys, [...keys].sort());
});

test("SHAPES values are path data", () => {
  for (const [code, d] of Object.entries(SHAPES)) {
    assert.equal(typeof d, "string", code);
    assert.ok(d.startsWith("M"), code);
    assert.match(d, /^[MLHVZ0-9.\-\s,]+$/, code);
  }
});

test("convert handles fallback codes, merging and skipping", () => {
  const square = (x, y) => [
    [
      [x, y],
      [x + 10, y],
      [x + 10, y + 10],
      [x, y + 10],
      [x, y],
    ],
  ];
  const geojson = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { ISO_A2: "-99", ISO_A2_EH: "FR" },
        geometry: { type: "Polygon", coordinates: square(0, 40) },
      },
      {
        type: "Feature",
        properties: { ISO_A2: "FR", ISO_A2_EH: "FR" },
        geometry: {
          type: "MultiPolygon",
          coordinates: [
            square(20, 40),
            [
              [
                [30, 40],
                [30, 40],
                [35, 40],
                [35, 45],
                [30, 40],
              ],
            ],
          ],
        },
      },
      {
        type: "Feature",
        properties: { ISO_A2: "-99", ISO_A2_EH: "-99" },
        geometry: { type: "Polygon", coordinates: square(50, 0) },
      },
      {
        type: "Feature",
        properties: { ISO_A2: "AQ", ISO_A2_EH: "AQ" },
        geometry: { type: "Polygon", coordinates: square(0, -80) },
      },
    ],
  };
  const { viewBox, shapes } = convert(geojson);
  assert.deepEqual(Object.keys(shapes), ["FR"]);
  assert.match(viewBox, /^0 0 1000 \d+(\.\d+)?$/);
  assert.equal(shapes.FR.match(/M/g).length, 3);
  assert.match(shapes.FR, /^[MLZ0-9.\- ]+$/);
  assert.ok(!/(\d+(?:\.\d)? \d+(?:\.\d)?)L\1(?!\d)/.test(shapes.FR));
});
