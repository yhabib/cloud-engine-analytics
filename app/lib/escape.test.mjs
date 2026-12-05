import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { escape } from "./escape.js";

test("escape handles all five characters", () => {
  assert.equal(escape(`&<>"'`), "&amp;&lt;&gt;&quot;&#39;");
});

test("escape returns an empty string for null and undefined", () => {
  assert.equal(escape(null), "");
  assert.equal(escape(undefined), "");
});

test("escape converts numbers to strings", () => {
  assert.equal(escape(42), "42");
});

test("escape.js has no import statement", () => {
  const src = readFileSync(new URL("./escape.js", import.meta.url), "utf8");
  assert.equal(/^\s*import\b/m.test(src), false);
  assert.equal(/\bimport\s*\(/.test(src), false);
});
