// @ts-check
// World map of visitors by country. Pure functions that return markup; no dependencies.
// Colours come from CSS (app/styles/map.css) through the class names used here.
import { VIEWBOX, SHAPES } from "./world.js";
import { html } from "@cloud-engine-analytics/shared/ui/html.js";

/** @typedef {import("./types.js").Row} Row */
/** @typedef {Row & { name?: string }} Place */

const LABEL = "Map of visitors by country. The Countries tab lists the same data.";

/**
 * @param {number} value
 * @param {number} max
 */
export function fillShare(value, max) {
  if (!Number.isFinite(value) || !Number.isFinite(max) || value <= 0 || max <= 0) return 0;
  return Math.round(20 + (80 * Math.min(value, max)) / max);
}

/**
 * @param {string | null} name
 * @param {unknown} visitors
 */
export function readoutText(name, visitors) {
  const n = Number(visitors) || 0;
  return `${name}: ${n.toLocaleString("en-US")} ${n === 1 ? "visitor" : "visitors"}`;
}

/** @type {Intl.DisplayNames | undefined} */
let regionNames;
/** @param {string} code */
function regionName(code) {
  try {
    regionNames ??= new Intl.DisplayNames(["en"], { type: "region" });
    return regionNames.of(code) || code;
  } catch {
    return code;
  }
}

/** @param {readonly Place[] | null | undefined} places */
export function renderMap(places) {
  /** @type {Map<string, Place>} */
  const rows = new Map();
  for (const p of places ?? []) if (p && p.key) rows.set(p.key, p);
  let max = 0;
  for (const code of Object.keys(SHAPES)) {
    const v = /** @type {number} */ (rows.get(code)?.visitors); // undefined compares false below
    if (v > max) max = v;
  }
  const paths = Object.keys(SHAPES).map((code) => {
    const row = rows.get(code);
    const visitors = row && row.visitors > 0 ? row.visitors : 0;
    // biome-ignore format: preserve JSDoc @type cast parentheses for tsc
    const name = visitors > 0 ? (/** @type {Place} */ (row).name ?? code) : regionName(code);
    const text = readoutText(name, visitors);
    if (visitors > 0) {
      return html`<path class="map-country map-country--on" style="--map-share:${fillShare(visitors, max)}%" tabindex="0" role="img" aria-label="${text}" data-code="${code}" data-name="${name}" data-visitors="${visitors}" d="${SHAPES[code]}"><title>${text}</title></path>`;
    }
    return html`<path class="map-country" data-code="${code}" data-name="${name}" data-visitors="${visitors}" d="${SHAPES[code]}"><title>${text}</title></path>`;
  });
  return html`<div class="map"><svg class="map-svg" viewBox="${VIEWBOX}" role="group" aria-label="${LABEL}">${paths}</svg><p class="map-readout" aria-live="polite"></p></div>`;
}

/** @param {ParentNode} root */
export function initMap(root) {
  for (const map of root.querySelectorAll(".map")) {
    if (map.getAttribute("data-map-wired")) continue;
    map.setAttribute("data-map-wired", "true");
    const readout = map.querySelector(".map-readout");
    const show = (/** @type {Event} */ e) => {
      const el = /** @type {Element | null} */ (/** @type {Element | null} */ (e.target)?.closest?.(".map-country"));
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
