// Converts the Natural Earth 1:110m Admin 0 Countries GeoJSON into app/src/lib/world.ts.
// Usage: node app/tools/world.mjs <ne_110m_admin_0_countries.geojson> app/src/lib/world.ts
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const WIDTH = 1000;
const SOURCE_URL =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson";

const round = (n) => Math.round(n * 10) / 10;

function codeOf(properties = {}) {
  for (const key of ["ISO_A2_EH", "ISO_A2"]) {
    const v = properties[key];
    if (typeof v === "string" && /^[A-Za-z]{2}$/.test(v)) return v.toUpperCase();
  }
  return "";
}

function polygonsOf(geometry) {
  if (!geometry) return [];
  if (geometry.type === "Polygon") return [geometry.coordinates];
  if (geometry.type === "MultiPolygon") return geometry.coordinates;
  return [];
}

/** Pure conversion: GeoJSON object -> { viewBox, shapes } (equirectangular projection). */
export function convert(geojson) {
  const byCode = new Map();
  for (const feature of geojson.features ?? []) {
    const code = codeOf(feature.properties);
    if (!code || code === "AQ") continue;
    const polygons = byCode.get(code) ?? [];
    polygons.push(...polygonsOf(feature.geometry));
    byCode.set(code, polygons);
  }

  let minLat = Infinity;
  let maxLat = -Infinity;
  for (const polygons of byCode.values()) {
    for (const polygon of polygons) {
      for (const ring of polygon) {
        for (const [, lat] of ring) {
          if (lat < minLat) minLat = lat;
          if (lat > maxLat) maxLat = lat;
        }
      }
    }
  }
  if (!byCode.size) return { viewBox: `0 0 ${WIDTH} 0`, shapes: {} };

  const scale = WIDTH / 360;
  const project = ([lon, lat]) => [round((lon + 180) * scale), round((maxLat - lat) * scale)];

  const shapes = {};
  for (const code of [...byCode.keys()].sort()) {
    let d = "";
    for (const polygon of byCode.get(code)) {
      for (const ring of polygon) {
        const points = [];
        for (const coordinate of ring) {
          const p = project(coordinate);
          const last = points[points.length - 1];
          if (!last || last[0] !== p[0] || last[1] !== p[1]) points.push(p);
        }
        if (points.length > 1) {
          const first = points[0];
          const end = points[points.length - 1];
          if (first[0] === end[0] && first[1] === end[1]) points.pop();
        }
        if (points.length < 3) continue;
        d += `M${points.map(([x, y]) => `${x} ${y}`).join("L")}Z`;
      }
    }
    if (d) shapes[code] = d;
  }

  return { viewBox: `0 0 ${WIDTH} ${round((maxLat - minLat) * scale)}`, shapes };
}

/** Renders the generated module source. */
export function render({ viewBox, shapes }, inputName = "ne_110m_admin_0_countries.geojson") {
  const lines = Object.keys(shapes)
    .sort()
    .map((code) => `  ${JSON.stringify(code)}: ${JSON.stringify(shapes[code])},`);
  return `// GENERATED FILE, do not edit by hand.
// World map shapes for the site details page, simplified from Natural Earth
// 1:110m Admin 0 Countries (https://www.naturalearthdata.com/, public domain).
// Equirectangular projection, ${WIDTH} units wide, one decimal.
// To make it again, from the repository root:
//   curl -L -o ${inputName} ${SOURCE_URL}
//   node app/tools/world.mjs ${inputName} app/src/lib/world.ts
export const VIEWBOX = ${JSON.stringify(viewBox)};
export const SHAPES: Record<string, string> = {
${lines.join("\n")}
};
`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) {
    console.error("Usage: node app/tools/world.mjs <ne_110m_admin_0_countries.geojson> app/src/lib/world.ts");
    process.exit(1);
  }
  const geojson = JSON.parse(readFileSync(input, "utf8"));
  writeFileSync(output, render(convert(geojson)));
}
