import test from "node:test";
import assert from "node:assert/strict";
import { cssRules, readStyle } from "./css-helpers.ts";

const css = readStyle("preview");
const rules = cssRules(css);
const mobile = "max-width: 899px";

const classes = [
  "land-panel",
  "land-panel-top",
  "land-panel-live",
  "land-live-dot",
  "land-panel-range",
  "land-panel-range-btn",
  "land-panel-body",
  "land-panel-sentence",
  "land-panel-tiles",
  "land-panel-tile",
  "land-panel-chart",
  "land-panel-chart--scrub",
  "land-panel-bars",
  "land-panel-bars--grow",
  "land-panel-bar",
  "land-panel-bar--today",
  "land-panel-bar--on",
  "land-panel-you",
  "land-panel-you-rest",
  "land-panel-axis",
  "land-panel-hint",
  "land-panel-link",
  "land-live-now",
];

const hasClass = (name: string): boolean =>
  rules.some((r) => r.selectors.some((s: string) => new RegExp(`\\.${name}(?![\\w-])`).test(s)));

test("preview.css has rules for each class of the panel markup", () => {
  for (const c of classes) assert.ok(hasClass(c), `.${c}`);
});

test("the old preview rules are kept", () => {
  assert.ok(hasClass("preview"));
  assert.ok(hasClass("land-traffic-sentence"));
  assert.ok(hasClass("land-traffic-bar"));
});

test("every animation and transition of the panel sits under .js-motion", () => {
  let seen = 0;
  for (const r of rules) {
    const moving = Object.keys(r.decls).some((p) => /^(animation|transition)/.test(p));
    if (!moving) continue;
    for (const s of r.selectors as string[]) {
      if (!/\.land-panel/.test(s)) continue;
      seen++;
      assert.match(s, /\.js-motion\b/, s);
    }
  }
  assert.ok(seen >= 2);
});

test("the grow animation and the height transition are declared", () => {
  const grow = rules.find((r) =>
    r.selectors.some((s: string) => /\.js-motion .land-panel-bars--grow .land-panel-bar$/.test(s)),
  );
  assert.match(grow?.decls["animation"] ?? "", /900ms/);
  assert.match(grow?.decls["animation"] ?? "", /backwards/);
  assert.match(grow?.decls["animation-delay"] ?? "", /var\(--i\) \* 45ms/);
  const move = rules.find((r) => r.selectors.includes(".js-motion .land-panel-bar"));
  assert.match(move?.decls["transition"] ?? "", /height 500ms/);
  assert.ok(grow?.media?.includes("prefers-reduced-motion: no-preference"));
  assert.ok(move?.media?.includes("prefers-reduced-motion: no-preference"));
});

test("below 900px the panel hides the keys, the long label, the live count and the 5th tile", () => {
  const hidden = (sel: string): boolean =>
    rules.some((r) => r.media?.includes(mobile) && r.selectors.includes(sel) && r.decls["display"] === "none");
  assert.ok(hidden(".land-live-now"));
  assert.ok(hidden(".land-panel-you-rest"));
  assert.ok(hidden(".land-panel-range-btn kbd"));
  assert.ok(hidden(".land-panel-tile:nth-child(5)"));
  const tiles = rules.find((r) => r.media?.includes(mobile) && r.selectors.includes(".land-panel-tiles"));
  assert.match(tiles?.decls["grid-template-columns"] ?? "", /repeat\(2,/);
});

test("[hidden] wins over the display of the panel parts", () => {
  const r = rules.find((x) => x.selectors.includes(".land-panel[hidden]"));
  assert.ok(r);
  assert.ok(r.selectors.includes(".land-panel-hint[hidden]"));
  assert.ok(r.selectors.includes(".land-live-now[hidden]"));
  assert.equal(r.decls["display"], "none");
  assert.equal(r.media, null);
});

test("the panel has a visible focus ring", () => {
  const r = rules.find((x) => x.selectors.includes(".land-panel-chart:focus-visible"));
  assert.ok(r?.selectors.includes(".land-panel-range-btn:focus-visible"));
  assert.ok(r?.selectors.includes(".land-panel-tile:focus-visible"));
  assert.match(r?.decls["outline"] ?? "", /2px solid/);
});
