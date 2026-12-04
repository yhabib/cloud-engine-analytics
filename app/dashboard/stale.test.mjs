import test from "node:test";
import assert from "node:assert/strict";
import { markStale, markBusy } from "./stale.js";

function fakeElement() {
  const calls = [];
  return {
    calls,
    setAttribute: (...args) => calls.push(["set", ...args]),
    removeAttribute: (...args) => calls.push(["remove", ...args]),
  };
}

test("markStale sets and removes data-stale on each present element", () => {
  const first = fakeElement();
  const second = fakeElement();
  const elements = [first, null, second, undefined];
  markStale(elements, true);
  markStale(elements, false);
  for (const element of [first, second]) {
    assert.deepEqual(element.calls, [["set", "data-stale", ""], ["remove", "data-stale"]]);
  }
});

test("markBusy sets and removes aria-busy and skips missing elements", () => {
  const element = fakeElement();
  markBusy(element, true);
  markBusy(element, false);
  assert.deepEqual(element.calls, [["set", "aria-busy", "true"], ["remove", "aria-busy"]]);
  markBusy(null, true);
  markBusy(undefined, false);
});
