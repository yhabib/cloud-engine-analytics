import { test } from "node:test";
import assert from "node:assert/strict";
import { cssRules, readStyle, tokenNames, usedVars, hasRawColor } from "../css-helpers.mjs";

import { isHtml } from "@cloud-engine-analytics/shared/ui/html.ts";

const { fillShare, readoutText, renderMap, initMap } = await import("./map.js");
const { SHAPES } = await import("./world.js");

const row = (key, name, visitors) => ({ key, name, views: visitors, sessions: visitors, visitors });
const tagOf = (html, code) => html.match(new RegExp(`<path [^>]*data-code="${code}"[^>]*>`))[0];

test("fillShare", () => {
  assert.equal(fillShare(0, 50), 0);
  assert.equal(fillShare(50, 50), 100);
  assert.equal(fillShare(25, 50), 60);
  assert.ok(fillShare(1, 1000) >= 20);
  assert.equal(fillShare(5, 0), 0);
  assert.equal(fillShare(NaN, 10), 0);
  assert.equal(fillShare(80, 50), 100);
});

test("readoutText", () => {
  assert.equal(readoutText("Germany", 1), "Germany: 1 visitor");
  assert.equal(readoutText("Germany", 1234), "Germany: 1,234 visitors");
});

test("renderMap draws every country and marks those with visitors", () => {
  const html = String(renderMap([row("DE", "Germany", 30), row("FR", "France", 15), row("", "Unknown", 9)]));
  assert.equal((html.match(/<path /g) || []).length, Object.keys(SHAPES).length);
  const de = tagOf(html, "DE");
  assert.match(de, /map-country--on/);
  assert.match(de, /--map-share:100%/);
  assert.match(de, /tabindex="0"/);
  assert.match(de, /aria-label="Germany: 30 visitors"/);
  assert.match(tagOf(html, "FR"), /--map-share:60%/);
  const br = tagOf(html, "BR");
  assert.doesNotMatch(br, /map-country--on/);
  assert.doesNotMatch(br, /tabindex/);
  assert.match(html, /<path [^>]*data-code="BR"[^>]*><title>Brazil: 0 visitors<\/title>/);
  assert.match(html, /aria-label="Map of visitors by country\. The Countries tab lists the same data\."/);
  assert.match(html, /<p class="map-readout" aria-live="polite"><\/p>/);
});

test("renderMap escapes names and handles no data", () => {
  const html = String(renderMap([row("DE", "<b>x</b>", 3)]));
  assert.ok(!html.includes("<b>"));
  assert.ok(html.includes("&lt;b&gt;x&lt;/b&gt;"));
  const empty = String(renderMap([]));
  assert.equal((empty.match(/<path /g) || []).length, Object.keys(SHAPES).length);
  assert.ok(!empty.includes("map-country--on"));
});

function fakeRoot() {
  const attrs = {};
  const readout = { textContent: "" };
  const handlers = {};
  const map = {
    getAttribute: (k) => attrs[k] ?? null,
    setAttribute: (k, v) => {
      attrs[k] = v;
    },
    querySelector: () => readout,
    addEventListener: (type, fn) => {
      handlers[type] = fn;
    },
  };
  return { root: { querySelectorAll: () => [map] }, attrs, readout, handlers };
}

test("initMap wires once and sets and clears the readout", () => {
  const f = fakeRoot();
  initMap(f.root);
  assert.equal(f.attrs["data-map-wired"], "true");
  const first = f.handlers.pointerover;
  initMap(f.root);
  assert.equal(f.handlers.pointerover, first);
  const target = {
    closest: () => target,
    getAttribute: (k) => ({ "data-name": "Germany", "data-visitors": "30" })[k],
  };
  f.handlers.pointerover({ target });
  assert.equal(f.readout.textContent, "Germany: 30 visitors");
  f.handlers.pointerout({ target });
  assert.equal(f.readout.textContent, "");
  f.handlers.focusin({ target });
  assert.equal(f.readout.textContent, "Germany: 30 visitors");
  f.handlers.focusout({ target });
  assert.equal(f.readout.textContent, "");
});

test("map.css uses only tokens, no raw colour, and scoped selectors", () => {
  const css = readStyle("map");
  const tokens = tokenNames();
  for (const name of usedVars(css)) {
    if (name === "--map-share") continue;
    assert.ok(tokens.has(name), name);
  }
  assert.equal(hasRawColor(css), false);
  const rules = cssRules(css);
  for (const { selectors } of rules) for (const sel of selectors) assert.ok(sel.startsWith(".dash "), sel);
  const on = rules.find((r) => r.selectors.some((s) => s.endsWith(".map-country--on")));
  assert.match(Object.values(on.decls).join(" "), /--dash-bar/);
  assert.match(Object.values(on.decls).join(" "), /--dash-paper/);
});

test("renderMap returns Html", () => {
  assert.ok(isHtml(renderMap([])));
  assert.ok(isHtml(renderMap([row("DE", "Germany", 3)])));
});

test("a hostile place name comes out escaped", () => {
  const out = String(renderMap([row("DE", "<img src=x onerror=alert(1)>", 3)]));
  assert.ok(!out.includes("<img"));
  assert.ok(out.includes("&lt;img src=x onerror=alert(1)&gt;"));
});
