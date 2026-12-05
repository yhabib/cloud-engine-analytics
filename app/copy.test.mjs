import { test } from "node:test";
import assert from "node:assert/strict";
import { cssRules, readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const { copyFrom, init } = await import("@cloud-engine-analytics/shared/ui/copy.js");

function setup({ reject = false, missing = false } = {}) {
  const written = [];
  const timers = [];
  const cleared = [];
  const button = { dataset: { copy: "snip" }, textContent: "Copy" };
  const deps = {
    doc: { getElementById: (id) => (!missing && id === "snip" ? { textContent: "npm i x" } : null) },
    clipboard: {
      writeText: async (text) => {
        if (reject) throw new Error("denied");
        written.push(text);
      },
    },
    setTimer: (fn, ms) => {
      timers.push({ fn, ms });
      return timers.length;
    },
    clearTimer: (id) => cleared.push(id),
  };
  return { button, deps, written, timers, cleared };
}

test("copies the target text, shows Copied, then Copy", async () => {
  const { button, deps, written, timers } = setup();
  await copyFrom(button, deps);
  assert.deepEqual(written, ["npm i x"]);
  assert.equal(button.textContent, "Copied");
  assert.equal(timers[0].ms, 1600);
  timers[0].fn();
  assert.equal(button.textContent, "Copy");
});

test("shows Copy failed when writeText rejects", async () => {
  const { button, deps, timers } = setup({ reject: true });
  await copyFrom(button, deps);
  assert.equal(button.textContent, "Copy failed");
  timers[0].fn();
  assert.equal(button.textContent, "Copy");
});

test("shows Copy failed when the target is missing", async () => {
  const { button, deps, written, timers } = setup({ missing: true });
  await copyFrom(button, deps);
  assert.equal(button.textContent, "Copy failed");
  assert.deepEqual(written, []);
  assert.equal(timers[0].ms, 1600);
  timers[0].fn();
  assert.equal(button.textContent, "Copy");
});

test("a second copy within 1600 ms clears the first timer", async () => {
  const { button, deps, timers, cleared } = setup();
  await copyFrom(button, deps);
  await copyFrom(button, deps);
  assert.deepEqual(cleared, [1]);
  assert.equal(timers.length, 2);
  // The first timer is cleared, so the label stays "Copied" until the second fires.
  assert.equal(button.textContent, "Copied");
  timers[1].fn();
  assert.equal(button.textContent, "Copy");
});

test("init wires each button once even when called twice", () => {
  const listeners = [];
  const button = {
    dataset: { copy: "snip" },
    addEventListener: (type, fn) => listeners.push([type, fn]),
  };
  const root = { querySelectorAll: () => [button] };
  const { deps } = setup();
  init(root, deps);
  init(root, deps);
  assert.equal(listeners.length, 1);
  assert.equal(listeners[0][0], "click");
});

test("copy.css uses only tokens and no raw colour", () => {
  const rules = cssRules(readStyle("copy"));
  const declarations = rules.flatMap(({ decls }) => Object.values(decls)).join("\n");
  const tokens = tokenNames();
  for (const name of usedVars(declarations)) assert.ok(tokens.has(name), name);
  assert.equal(hasRawColor(declarations), false);
});
