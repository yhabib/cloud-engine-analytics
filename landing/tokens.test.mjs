import test from "node:test";
import assert from "node:assert/strict";
import { readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const COLORS = ["bg", "surface", "surface-2", "text", "text-muted", "border", "accent", "accent-hover",
  "on-accent", "danger", "danger-hover", "on-danger", "focus", "overlay"].map((n) => `--color-${n}`);
const AGREED = [
  ...COLORS, "--shadow-md", "--shadow-lg",
  "--font-sans", "--font-mono", "--text-xs", "--text-sm", "--text-md", "--text-lg", "--text-xl", "--text-2xl",
  "--leading-tight", "--leading-normal", "--weight-normal", "--weight-medium", "--weight-bold",
  "--space-1", "--space-2", "--space-3", "--space-4", "--space-6", "--space-8", "--space-12",
  "--radius-sm", "--radius-md", "--radius-lg", "--radius-full", "--control-height",
];

const tokens = readStyle("tokens");
const darkStart = tokens.indexOf(':root[data-theme="dark"]');
const lightCss = tokens.slice(0, darkStart);
const darkCss = tokens.slice(darkStart);

function values(css) {
  const out = {};
  for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}
const light = values(lightCss);
const dark = { ...light, ...values(darkCss) };

function lum(hex) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function ratio(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

test("every agreed token is declared", () => {
  const names = tokenNames();
  for (const n of AGREED) assert.ok(names.has(n), `missing ${n}`);
  assert.match(lightCss, /color-scheme:\s*light;/);
  assert.doesNotMatch(tokens, /prefers-color-scheme/);
  assert.match(darkCss, /color-scheme:\s*dark;/);
});

test("dark block redefines every colour and shadow token", () => {
  assert.ok(darkStart > 0);
  const d = values(darkCss);
  for (const n of [...COLORS, "--shadow-md", "--shadow-lg"]) assert.ok(n in d, `dark lacks ${n}`);
});

test("colours are hex except the overlay", () => {
  for (const theme of [light, dark])
    for (const n of COLORS.filter((c) => c !== "--color-overlay"))
      assert.match(theme[n], /^#[0-9a-f]{6}$/i, n);
});

const PAIRS = [
  ["--color-text", "--color-bg"], ["--color-text", "--color-surface"],
  ["--color-text-muted", "--color-bg"], ["--color-text-muted", "--color-surface"],
  ["--color-on-accent", "--color-accent"], ["--color-on-danger", "--color-danger"],
];
for (const [name, theme] of [["light", light], ["dark", dark]]) {
  test(`contrast reaches 4.5:1 in ${name} theme`, () => {
    for (const [fg, bg] of PAIRS) {
      const r = ratio(theme[fg], theme[bg]);
      assert.ok(r >= 4.5, `${fg} on ${bg}: ${r.toFixed(2)}`);
    }
  });
}

test("base.css uses only declared tokens and no raw colour", () => {
  const base = readStyle("base");
  const names = tokenNames();
  for (const v of usedVars(base)) assert.ok(names.has(v), `undeclared ${v}`);
  assert.equal(hasRawColor(base), false);
});

const DASH_COLORS = ["paper", "ink", "ink-2", "ink-3", "rule", "sky-0", "sky-1", "chip", "chip-hover", "accent",
  "on-accent", "up", "down", "live", "menu", "pill", "pill-ink",
  ...[1, 2, 3, 4].flatMap((n) => [`tile-${n}-bg`, `tile-${n}-ink`])].map((n) => `--dash-${n}`);
const DASH_HEX = DASH_COLORS.filter((n) => !/rule|chip/.test(n));

test("every dashboard token is declared", () => {
  const names = tokenNames();
  for (const n of [...DASH_COLORS, "--dash-menu-shadow", "--font-dash", "--ease-out"])
    assert.ok(names.has(n), `missing ${n}`);
});

test("dark block redefines every --dash colour and the menu shadow", () => {
  const d = values(darkCss);
  for (const n of [...DASH_COLORS, "--dash-menu-shadow"]) assert.ok(n in d, `dark lacks ${n}`);
});

test("accent values", () => {
  assert.equal(light["--dash-accent"], "#d23f27");
  assert.equal(dark["--dash-accent"], "#f26a52");
});

test("dashboard hex tokens are 6-digit hex", () => {
  for (const theme of [light, dark]) for (const n of DASH_HEX) assert.match(theme[n], /^#[0-9a-f]{6}$/i, n);
});

for (const [name, theme] of [["light", light], ["dark", dark]]) {
  test(`dashboard contrast reaches 4.5:1 in ${name} theme`, () => {
    const pairs = [];
    for (const fg of ["--dash-ink", "--dash-ink-2", "--dash-ink-3"])
      for (const bg of ["--dash-paper", "--dash-sky-1"]) pairs.push([fg, bg]);
    for (const n of [1, 2, 3, 4]) pairs.push([`--dash-tile-${n}-ink`, `--dash-tile-${n}-bg`]);
    for (const [fg, bg] of pairs) {
      const r = ratio(theme[fg], theme[bg]);
      assert.ok(r >= 4.5, `${fg} on ${bg}: ${r.toFixed(2)}`);
    }
  });
}

for (const [name, theme] of [["light", light], ["dark", dark]]) {
  test(`change arrow colours reach 3:1 on the sky in ${name} theme`, () => {
    for (const fg of ["--dash-up", "--dash-down"]) {
      const r = ratio(theme[fg], theme["--dash-sky-1"]);
      assert.ok(r >= 3, `${fg}: ${r.toFixed(2)}`);
    }
  });
}

for (const [name, theme] of [["light", light], ["dark", dark]]) {
  test(`live dot reaches 3:1 on the sky in ${name} theme`, () => {
    const r = ratio(theme["--dash-live"], theme["--dash-sky-1"]);
    assert.ok(r >= 3, `--dash-live: ${r.toFixed(2)}`);
  });
}

test("fonts.css has no raw colour", () => {
  assert.equal(hasRawColor(readStyle("fonts")), false);
});

const CODE = ["--dash-code", "--dash-code-ink", "--dash-code-dim", "--dash-code-em",
  "--dash-code-button", "--dash-code-button-hover"];

test("code block tokens are declared, redefined in dark, and readable", () => {
  const names = tokenNames();
  const d = values(darkCss);
  for (const n of CODE) {
    assert.ok(names.has(n), `missing ${n}`);
    assert.ok(n in values(lightCss), `light lacks ${n}`);
    assert.ok(n in d, `dark lacks ${n}`);
  }
  for (const n of CODE.slice(0, 4)) {
    assert.match(light[n], /^#[0-9a-f]{6}$/i, n);
    assert.match(dark[n], /^#[0-9a-f]{6}$/i, n);
  }
  for (const [name, theme] of [["light", light], ["dark", dark]])
    for (const n of ["--dash-code-ink", "--dash-code-dim", "--dash-code-em"]) {
      const r = ratio(theme[n], theme["--dash-code"]);
      assert.ok(r >= 4.5, `${name} ${n}: ${r.toFixed(2)}`);
    }
});
