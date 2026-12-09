import test from "node:test";
import assert from "node:assert/strict";
import { rangeForKey } from "./keys.ts";

test("w and t pick the range in both cases", () => {
  assert.equal(rangeForKey({ key: "w" }), "7d");
  assert.equal(rangeForKey({ key: "W" }), "7d");
  assert.equal(rangeForKey({ key: "t" }), "30d");
  assert.equal(rangeForKey({ key: "T" }), "30d");
  assert.equal(rangeForKey({ key: "x" }), null);
  assert.equal(rangeForKey({ key: "Escape" }), null);
});

test("modifiers disable the keys", () => {
  for (const m of ["metaKey", "ctrlKey", "altKey"]) assert.equal(rangeForKey({ key: "w", [m]: true }), null, m);
});

test("form fields and content-editable targets are ignored", () => {
  for (const tagName of ["INPUT", "TEXTAREA", "SELECT", "input"])
    assert.equal(rangeForKey({ key: "t", target: { tagName } }), null, tagName);
  assert.equal(rangeForKey({ key: "t", target: { tagName: "DIV", isContentEditable: true } }), null);
  assert.equal(rangeForKey({ key: "t", target: { tagName: "BODY" } }), "30d");
  assert.equal(rangeForKey({ key: "t", target: null }), "30d");
});
