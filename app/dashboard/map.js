// World map of visitors by country. Pure functions that return markup; no dependencies.
// Colours come from CSS (app/styles/map.css) through the class names used here.
import { VIEWBOX, SHAPES } from "./world.js";
import { escape } from "./chart.js";

const LABEL = "Map of visitors by country. The Countries tab lists the same data.";

export function fillShare(value, max) {
  if (!Number.isFinite(value) || !Number.isFinite(max) || value <= 0 || max <= 0) return 0;
  return Math.round(20 + (80 * Math.min(value, max)) / max);
}

export function readoutText(name, visitors) {
  const n = Number(visitors) || 0;
  return `${name}: ${n.toLocaleString("en-US")} ${n === 1 ? "visitor" : "visitors"}`;
}

let regionNames;
function regionName(code) {
  try {
    regionNames ??= new Intl.DisplayNames(["en"], { type: "region" });
    return regionNames.of(code) || code;
  } catch {
    return code;
  }
}

export function renderMap(places) {
  const rows = new Map();
  for (const p of places ?? []) if (p && p.key) rows.set(p.key, p);
  let max = 0;
  for (const code of Object.keys(SHAPES)) {
    const v = rows.get(code)?.visitors;
    if (v > max) max = v;
  }
  const paths = Object.keys(SHAPES).map((code) => {
    const row = rows.get(code);
    const visitors = row && row.visitors > 0 ? row.visitors : 0;
    const name = visitors > 0 ? (row.name ?? code) : regionName(code);
    const text = readoutText(name, visitors);
    const base = `data-code="${escape(code)}" data-name="${escape(name)}" data-visitors="${visitors}" d="${escape(SHAPES[code])}"`;
    const title = `<title>${escape(text)}</title>`;
    if (visitors > 0) {
      return `<path class="map-country map-country--on" style="--map-share:${fillShare(visitors, max)}%" tabindex="0" role="img" aria-label="${escape(text)}" ${base}>${title}</path>`;
    }
    return `<path class="map-country" ${base}>${title}</path>`;
  });
  return `<div class="map"><svg class="map-svg" viewBox="${escape(VIEWBOX)}" role="group" aria-label="${escape(LABEL)}">${paths.join("")}</svg><p class="map-readout" aria-live="polite"></p></div>`;
}

export function initMap(root) {
  for (const map of root.querySelectorAll(".map")) {
    if (map.getAttribute("data-map-wired")) continue;
    map.setAttribute("data-map-wired", "true");
    const readout = map.querySelector(".map-readout");
    const show = (e) => {
      const el = e.target?.closest?.(".map-country");
      if (el && readout) {
        readout.textContent = readoutText(el.getAttribute("data-name"), el.getAttribute("data-visitors"));
      }
    };
    const clear = () => {
      if (readout) readout.textContent = "";
    };
    map.addEventListener("pointerover", show);
    map.addEventListener("focusin", show);
    map.addEventListener("pointerout", clear);
    map.addEventListener("focusout", clear);
  }
}
