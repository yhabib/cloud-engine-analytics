import { describe, expect, it } from "vitest";
import { convert } from "../../tools/world.mjs";
import { SHAPES, VIEWBOX } from "./world.ts";

describe("world", () => {
  it("VIEWBOX is a viewBox string", () => {
    expect(VIEWBOX).toMatch(/^0 0 \d+(\.\d+)? \d+(\.\d+)?$/);
  });

  it("SHAPES has valid keys and countries", () => {
    const keys = Object.keys(SHAPES);
    expect(keys.length).toBeGreaterThanOrEqual(150);
    for (const key of keys) expect(key).toMatch(/^[A-Z]{2}$/);
    for (const code of ["US", "DE", "FR", "NO", "BR", "IN", "CN", "AU", "ZA", "GB"]) expect(keys).toContain(code);
    expect(keys).not.toContain("AQ");
    expect(keys).toEqual([...keys].sort());
  });

  it("SHAPES values are path data", () => {
    for (const d of Object.values(SHAPES)) {
      expect(d.startsWith("M")).toBe(true);
      expect(d).toMatch(/^[MLHVZ0-9.\-\s,]+$/);
    }
  });

  it("convert handles fallback codes, merging and skipping", () => {
    const square = (x: number, y: number) => [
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
    const { viewBox, shapes } = convert(geojson) as { viewBox: string; shapes: Record<string, string> };
    expect(Object.keys(shapes)).toEqual(["FR"]);
    expect(viewBox).toMatch(/^0 0 1000 \d+(\.\d+)?$/);
    expect(shapes.FR.match(/M/g)).toHaveLength(3);
    expect(shapes.FR).toMatch(/^[MLZ0-9.\- ]+$/);
    expect(/(\d+(?:\.\d)? \d+(?:\.\d)?)L\1(?!\d)/.test(shapes.FR)).toBe(false);
  });
});
