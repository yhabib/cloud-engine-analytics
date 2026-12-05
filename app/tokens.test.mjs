import test from "node:test";
import assert from "node:assert/strict";
import { cssRules, readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const COLORS = [
  "bg",
  "surface",
  "surface-2",
  "text",
  "text-muted",
  "border",
  "accent",
  "accent-hover",
  "on-accent",
  "danger",
  "danger-hover",
  "on-danger",
  "focus",
  "overlay",
].map((n) => `--color-${n}`);
const AGREED = [
  ...COLORS,
  "--shadow-md",
  "--shadow-lg",
  "--font-sans",
  "--font-mono",
  "--text-xs",
  "--text-sm",
  "--text-md",
  "--text-lg",
  "--text-xl",
  "--text-2xl",
  "--leading-tight",
  "--leading-normal",
  "--weight-normal",
  "--weight-medium",
  "--weight-bold",
  "--space-1",
  "--space-2",
  "--space-3",
  "--space-4",
  "--space-6",
  "--space-8",
  "--space-12",
  "--radius-sm",
  "--radius-md",
  "--radius-lg",
  "--radius-full",
  "--control-height",
];

const rules = cssRules(readStyle("tokens"));
const lightRules = rules.filter(({ media, selectors }) => media === null && selectors.includes(":root"));
const darkRules = rules.filter(
  ({ media, selectors }) =>
    media === null &&
    selectors.some((selector) => /^:root\[data-theme\s*=\s*(?:"dark"|'dark'|dark)\s*\]$/.test(selector)),
);
const light = Object.assign({}, ...lightRules.map(({ decls }) => decls));
const overrides = Object.assign({}, ...darkRules.map(({ decls }) => decls));
const dark = { ...light, ...overrides };

function lum(hex) {
  const c = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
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
  assert.equal(light["color-scheme"], "light");
  assert.ok(!rules.some(({ media }) => media?.includes("prefers-color-scheme")));
  assert.equal(overrides["color-scheme"], "dark");
});

test("dark block redefines every colour and shadow token", () => {
  const lightIndex = rules.indexOf(lightRules[0]);
  assert.ok(lightIndex >= 0 && rules.indexOf(darkRules[0]) > lightIndex, "expected dark rules after :root");
  for (const n of [...COLORS, "--shadow-md", "--shadow-lg"]) assert.ok(n in overrides, `dark lacks ${n}`);
});

test("colours are hex except the overlay", () => {
  for (const theme of [light, dark])
    for (const n of COLORS.filter((c) => c !== "--color-overlay")) assert.match(theme[n], /^#[0-9a-f]{6}$/i, n);
});

const PAIRS = [
  ["--color-text", "--color-bg"],
  ["--color-text", "--color-surface"],
  ["--color-text-muted", "--color-bg"],
  ["--color-text-muted", "--color-surface"],
  ["--color-on-accent", "--color-accent"],
  ["--color-on-danger", "--color-danger"],
];
for (const [name, theme] of [
  ["light", light],
  ["dark", dark],
]) {
  test(`contrast reaches 4.5:1 in ${name} theme`, () => {
    for (const [fg, bg] of PAIRS) {
      const r = ratio(theme[fg], theme[bg]);
      assert.ok(r >= 4.5, `${fg} on ${bg}: ${r.toFixed(2)}`);
    }
  });
}

test("base.css uses only declared tokens and no raw colour", () => {
  const base = cssRules(readStyle("base"))
    .flatMap(({ decls }) => Object.values(decls))
    .join("\n");
  const names = tokenNames();
  for (const v of usedVars(base)) assert.ok(names.has(v), `undeclared ${v}`);
  assert.equal(hasRawColor(base), false);
});

const DASH_COLORS = [
  "paper",
  "ink",
  "ink-2",
  "ink-3",
  "rule",
  "sky-0",
  "sky-1",
  "chip",
  "chip-hover",
  "accent",
  "alert",
  "on-accent",
  "menu",
  "pill",
  "pill-ink",
  ...[1, 2, 3, 4].flatMap((n) => [`tile-${n}-bg`, `tile-${n}-ink`]),
].map((n) => `--dash-${n}`);
const DASH_HEX = DASH_COLORS.filter((n) => !/rule|chip/.test(n));
const NEW_DASH = ["bar", "horizon", "head", "chip-edge"].map((n) => `--dash-${n}`);
const RGBA = /^rgba\(\s*(\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\s*\)$/;
const HEX6 = /^#[0-9a-f]{6}$/i;

function blend(fg, bg) {
  const m = RGBA.exec(fg);
  if (!m) return fg;
  const a = Number(m[4]);
  const b = [1, 3, 5].map((i) => parseInt(bg.slice(i, i + 2), 16));
  const out = [1, 2, 3].map((i, k) => Math.round(Number(m[i]) * a + b[k] * (1 - a)));
  return "#" + out.map((v) => v.toString(16).padStart(2, "0")).join("");
}

test("new dashboard tokens are declared in both blocks with the agreed values", () => {
  for (const n of NEW_DASH) {
    assert.ok(n in light, `light lacks ${n}`);
    assert.ok(n in overrides, `dark lacks ${n}`);
  }
  for (const n of ["--dash-bar", "--dash-horizon", "--dash-head"]) assert.equal(light[n], light["--dash-ink"], n);
  assert.equal(light["--dash-chip-edge"], "transparent");
  assert.equal(overrides["--dash-bar"], "#bdb8ac");
  assert.equal(overrides["--dash-horizon"], "rgba(242, 239, 232, 0.42)");
  assert.equal(overrides["--dash-head"], "rgba(242, 239, 232, 0.34)");
  assert.equal(overrides["--dash-chip-edge"], "rgba(242, 239, 232, 0.13)");
});

test("dark sky ends in the paper colour", () => {
  assert.equal(dark["--dash-sky-1"], dark["--dash-paper"]);
});

test("dark bar reaches 3:1 on the paper", () => {
  const r = ratio(dark["--dash-bar"], dark["--dash-paper"]);
  assert.ok(r >= 3, `--dash-bar: ${r.toFixed(2)}`);
});

test("every dashboard token is declared", () => {
  const names = tokenNames();
  for (const n of [...DASH_COLORS, "--dash-menu-shadow", "--font-dash", "--ease-out"])
    assert.ok(names.has(n), `missing ${n}`);
});

test("dark block redefines every --dash colour and the menu shadow", () => {
  for (const n of [...DASH_COLORS, "--dash-menu-shadow"]) assert.ok(n in overrides, `dark lacks ${n}`);
});

test("accent values", () => {
  assert.equal(light["--dash-accent"], "#d23f27");
  assert.equal(dark["--dash-accent"], "#f26a52");
});

test("dashboard hex tokens are 6-digit hex (tile backgrounds may be rgba)", () => {
  for (const theme of [light, dark])
    for (const n of DASH_HEX) {
      if (/^--dash-tile-\d-bg$/.test(n)) assert.ok(HEX6.test(theme[n]) || RGBA.test(theme[n]), n);
      else assert.match(theme[n], HEX6, n);
    }
});

for (const [name, theme] of [
  ["light", light],
  ["dark", dark],
]) {
  test(`dashboard contrast reaches 4.5:1 in ${name} theme`, () => {
    const pairs = [];
    for (const fg of ["--dash-ink", "--dash-ink-2", "--dash-ink-3"])
      for (const bg of ["--dash-paper", "--dash-sky-1"]) pairs.push([fg, bg]);
    for (const n of [1, 2, 3, 4]) pairs.push([`--dash-tile-${n}-ink`, `--dash-tile-${n}-bg`]);
    for (const [fg, bg] of pairs) {
      const r = ratio(theme[fg], blend(theme[bg], theme["--dash-paper"]));
      assert.ok(r >= 4.5, `${fg} on ${bg}: ${r.toFixed(2)}`);
    }
  });
}

test("the live token is no longer declared", () => {
  assert.ok(!rules.some(({ decls }) => Object.hasOwn(decls, "--dash-live")));
});

test("fonts.css has no raw colour", () => {
  assert.equal(hasRawColor(readStyle("fonts")), false);
});

const CODE = [
  "--dash-code",
  "--dash-code-ink",
  "--dash-code-dim",
  "--dash-code-em",
  "--dash-code-button",
  "--dash-code-button-hover",
];

test("code block tokens are declared, redefined in dark, and readable", () => {
  const names = tokenNames();
  for (const n of CODE) {
    assert.ok(names.has(n), `missing ${n}`);
    assert.ok(n in light, `light lacks ${n}`);
    assert.ok(n in overrides, `dark lacks ${n}`);
  }
  for (const n of CODE.slice(0, 4)) {
    assert.match(light[n], /^#[0-9a-f]{6}$/i, n);
    assert.match(dark[n], /^#[0-9a-f]{6}$/i, n);
  }
  for (const [name, theme] of [
    ["light", light],
    ["dark", dark],
  ])
    for (const n of ["--dash-code-ink", "--dash-code-dim", "--dash-code-em"]) {
      const r = ratio(theme[n], theme["--dash-code"]);
      assert.ok(r >= 4.5, `${name} ${n}: ${r.toFixed(2)}`);
    }
});

for (const [name, theme] of [
  ["light", light],
  ["dark", dark],
]) {
  test(`--dash-alert reaches 4.5:1 on sky and paper in ${name} theme`, () => {
    for (const bg of ["--dash-sky-0", "--dash-sky-1", "--dash-paper"]) {
      const r = ratio(theme["--dash-alert"], blend(theme[bg], theme["--dash-paper"]));
      assert.ok(r >= 4.5, `--dash-alert on ${bg}: ${r.toFixed(2)}`);
    }
  });
}

test("message and error text use --dash-alert", () => {
  const rules = cssRules(readStyle("dashboard"));
  for (const sel of [".dash .dash-message", ".dash .dashboard__state--error"]) {
    const rule = rules.find(({ selectors }) => selectors.includes(sel));
    assert.equal(rule?.decls.color, "var(--dash-alert)", sel);
  }
});
