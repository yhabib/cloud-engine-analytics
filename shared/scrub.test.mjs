import { test } from "node:test";
import assert from "node:assert/strict";
import { indexFromX, stepIndex } from "./scrub.js";

test("indexFromX and stepIndex", () => {
  assert.equal(indexFromX(144, 100, 444, 44, 4), 0);
  assert.equal(indexFromX(543, 100, 444, 44, 4), 3);
  assert.equal(indexFromX(120, 100, 444, 44, 4), null);
  assert.equal(indexFromX(545, 100, 444, 44, 4), null);
  assert.equal(indexFromX(5, 0, 0, 0, 4), null);
  assert.equal(stepIndex(null, -1, 5), 4);
  assert.equal(stepIndex(null, 1, 5), 0);
  assert.equal(stepIndex(4, 1, 5), 4);
  assert.equal(stepIndex(0, -1, 5), 0);
  assert.equal(stepIndex(null, 1, 0), null);
});
