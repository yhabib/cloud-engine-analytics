import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { uiDir } from "@cloud-engine-analytics/shared/paths.mjs";
import { escape as libEscape } from "./lib/escape.js";
import { escape, Html, html, raw, isHtml, setHtml, replaceHtml } from "@cloud-engine-analytics/shared/ui/html.js";

test("escape handles all five characters", () => {
  assert.equal(escape(`&<>"'`), "&amp;&lt;&gt;&quot;&#39;");
});

test("escape handles null, undefined and numbers", () => {
  assert.equal(escape(null), "");
  assert.equal(escape(undefined), "");
  assert.equal(escape(42), "42");
});

test("html escapes strings in text and quoted attributes", () => {
  const out = String(html`<a title="${'"><img src=x onerror=alert(1)>'}">${"<b>"}</a>`);
  assert.equal(out, '<a title="&quot;&gt;&lt;img src=x onerror=alert(1)&gt;">&lt;b&gt;</a>');
});

test("numbers and booleans render; null and undefined are empty", () => {
  assert.equal(String(html`${1}|${0}|${true}|${false}|${null}|${undefined}`), "1|0|true|false||");
});

test("nested Html is not escaped, plain markup strings are", () => {
  assert.equal(String(html`<p>${html`<b>x</b>`}${raw("<i>y</i>")}</p>`), "<p><b>x</b><i>y</i></p>");
  assert.equal(String(html`${"<b>x</b>"}`), "&lt;b&gt;x&lt;/b&gt;");
});

test("arrays convert items by the same rules and join with no separator", () => {
  assert.equal(String(html`${["a", 1, null]}`), "a1");
  assert.equal(String(html`<ul>${[1, 2].map((n) => html`<li>${n}</li>`)}</ul>`), "<ul><li>1</li><li>2</li></ul>");
  assert.equal(String(html`${["<", html`<b>`, ["&", [raw("<i>")]]]}`), "&lt;<b>&amp;<i>");
  assert.equal(String(html`${[]}`), "");
});

test("html and raw return Html; isHtml and String work", () => {
  const a = html`<b>x</b>`;
  const b = raw("<i>y</i>");
  assert.ok(a instanceof Html && b instanceof Html);
  assert.ok(isHtml(a) && isHtml(b));
  assert.equal(isHtml("<b>"), false);
  assert.equal(isHtml({}), false);
  assert.equal(isHtml({ toString: () => "x" }), false);
  assert.equal(String(a), "<b>x</b>");
  assert.equal(String(b), "<i>y</i>");
  assert.equal(String(html``), "");
});

test("setHtml and replaceHtml write markup", () => {
  const el = { innerHTML: "", outerHTML: "" };
  setHtml(el, html`<b>${"<"}</b>`);
  assert.equal(el.innerHTML, "<b>&lt;</b>");
  replaceHtml(el, raw("<i>z</i>"));
  assert.equal(el.outerHTML, "<i>z</i>");
});

test("setHtml and replaceHtml reject plain strings", () => {
  const el = { innerHTML: "keep", outerHTML: "keep" };
  assert.throws(() => setHtml(el, "<b>x</b>"), TypeError);
  assert.throws(() => replaceHtml(el, "<b>x</b>"), TypeError);
  assert.deepEqual(el, { innerHTML: "keep", outerHTML: "keep" });
});

test("html.js has no import statement", () => {
  const src = readFileSync(join(uiDir, "html.js"), "utf8");
  assert.equal(/^\s*import\b/m.test(src), false);
  assert.equal(/\bimport\s*\(/.test(src), false);
});

test("chart.js re-exports the one escape", () => {
  assert.strictEqual(libEscape, escape);
});
