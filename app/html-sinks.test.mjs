import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const htmlModule = "app/ui/html.js";
const sourceDirs = ["app/dashboard", "app/settings", "app/ui", "landing/preview"];
const comment = String.raw`\/\*[\s\S]*?\*\/|\/\/[^\r\n]*`;
const trivia = String.raw`(?:\s|${comment})*`;

function* sourceFiles(dir) {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory() && !["node_modules", "dist"].includes(entry.name)) {
      yield* sourceFiles(path);
    } else if (entry.isFile() && /\.(?:m?js|ts)$/.test(path) && !path.endsWith(".test.mjs") && !path.endsWith(".d.ts")) {
      if (path !== htmlModule) yield path;
    }
  }
}

function hasMarkupSink(source) {
  return /innerHTML|outerHTML|insertAdjacentHTML|document\s*\.\s*write/.test(source);
}

function importsEscape(source) {
  const imports = new RegExp(
    String.raw`\bimport\b((?:\s|[\w{}$,*]|"[^"\n]*"|'[^'\n]*'|${comment})+?)\bfrom\b${trivia}["']`,
    "g",
  );
  for (const [, clause] of source.matchAll(imports)) {
    const bindings = clause.replace(new RegExp(comment, "g"), " ");
    if (/(?<![\w$])escape(?![\w$])/.test(bindings)) return true;
  }
  return false;
}

function hasDynamicRaw(source) {
  const literalArgument =
    /^\s*("(?:\\[\s\S]|[^"\\\r\n])*"|'(?:\\[\s\S]|[^'\\\r\n])*'|`(?:\\[\s\S]|[^`\\])*`)\s*,?\s*\)/;
  const calls = new RegExp(String.raw`(?<![\w$])raw\b${trivia}\(`, "g");
  for (const call of source.matchAll(calls)) {
    const argument = source.slice(call.index + call[0].length).match(literalArgument)?.[1];
    if (!argument || (argument.startsWith("`") && argument.includes("${"))) return true;
  }
  return false;
}

function hasLocalEscaping(source) {
  return [
    ["&", "&amp;"],
    ["<", "&lt;"],
  ].some(([character, entity]) => {
    const quoted = (value) => `["'\x60]${value}["'\x60]`;
    const pattern = String.raw`\/(?:\\.|[^/\\\r\n])*${character}(?:\\.|[^/\\\r\n])*\/[a-z]*`;
    const arrow = String.raw`(?:\([^)]*\)|[\w$]+)\s*=>\s*`;
    const replace = String.raw`\.replace(?:All)?${trivia}\(${trivia}`;
    const direct = new RegExp(
      `${replace}(?:${quoted(character)}|${pattern})${trivia},${trivia}(?:${arrow})?${quoted(entity)}`,
    );
    const mapping = new RegExp(String.raw`${quoted(character)}\s*(?::|\?)\s*${quoted(entity)}`);
    return direct.test(source) || (mapping.test(source) && new RegExp(replace).test(source));
  });
}

test("markup sink guard catches DOM writes", () => {
  for (const source of [
    "el.innerHTML = x",
    "el.outerHTML = x",
    "el.insertAdjacentHTML('beforeend', x)",
    "document.write(x)",
  ]) {
    assert.ok(hasMarkupSink(source), source);
  }
  assert.equal(hasMarkupSink("setHtml(el, x); replaceHtml(el, x); el.textContent = x"), false);
});

test("escape import guard catches named and aliased bindings", () => {
  for (const source of [
    'import { escape } from "./chart.js"',
    'import { html,\n escape as encode } from "./html.js"',
    'import { encode as /* local name */ escape } from "./html.js"',
    'import { escape } from /* shared module */ "./html.js"',
    'import escape from "./html.js"',
    'import * as escape from "./html.js"',
  ]) {
    assert.ok(importsEscape(source), source);
  }
  assert.equal(importsEscape('import { html, /* escape */ unescape } from "./escape.js";'), false);
});

test("raw argument guard accepts only static literals", () => {
  for (const source of [
    "raw(label)",
    `raw(\`<b>\${x}</b>\`)`,
    "raw('<b>' + label)",
    "raw(makeMarkup())",
    "raw /* markup */ (label)",
  ]) {
    assert.ok(hasDynamicRaw(source), source);
  }
  for (const source of [
    "raw(\n '<b>example</b>',\n)",
    'raw("<b>example</b>")',
    "raw(`<b>\\`</b>`)",
    "raw /* markup */ ('<b>example</b>')",
  ]) {
    assert.equal(hasDynamicRaw(source), false, source);
  }
});

test("local escaping guard catches replace chains and entity maps", () => {
  for (const source of [
    `text.replace(/&/g, "&amp;").replace(/</g, "&lt;")`,
    `text.replaceAll('<', '&lt;')`,
    `text.replace(/&/g, /* entity */ '&amp;')`,
    `text.replace(/</g, () => '&lt;')`,
    `text.replace(/[&<]/g, (c) => c === "&" ? "&amp;" : "&lt;")`,
    `const entities = { "&": "&amp;" }; text.replace(/[&<>]/g, (c) => entities[c]);`,
  ]) {
    assert.ok(hasLocalEscaping(source), source);
  }
  assert.equal(hasLocalEscaping(`html\`<p>&amp; \${text.replace(/_/g, " ")}</p>\``), false);
});

test("the trusted markup module exists", () => {
  assert.ok(existsSync(join(root, htmlModule)), htmlModule);
});

test("app/dashboard/chart.js has no escape export", async () => {
  const chartModule = new URL("./dashboard/chart.js", import.meta.url);
  // The chart module was deleted. Check its exports if it is restored.
  const chart = existsSync(chartModule) ? await import(chartModule.href) : undefined;
  assert.equal(chart?.escape, undefined, "app/dashboard/chart.js exports escape");
});

const rules = [
  [hasMarkupSink, "write markup through setHtml or replaceHtml"],
  [importsEscape, "interpolate values with html instead of importing escape"],
  [hasDynamicRaw, "pass a string literal to raw"],
  [hasLocalEscaping, "interpolate values with html instead of escaping them locally"],
];

for (const file of [...sourceDirs.flatMap((dir) => [...sourceFiles(dir)]), "landing/redirect.js"].sort()) {
  test(`${file} follows the trusted markup rules`, () => {
    const source = readFileSync(join(root, file), "utf8");
    const violations = rules.filter(([violates]) => violates(source)).map(([, message]) => message);
    assert.deepEqual(violations, [], file);
  });
}
