import { expect, test } from "vitest";
import { indexFromX, stepIndex } from "./scrub.ts";

test("indexFromX and stepIndex", () => {
  expect(indexFromX(144, 100, 444, 44, 4)).toBe(0);
  expect(indexFromX(543, 100, 444, 44, 4)).toBe(3);
  expect(indexFromX(120, 100, 444, 44, 4)).toBe(null);
  expect(indexFromX(545, 100, 444, 44, 4)).toBe(null);
  expect(indexFromX(5, 0, 0, 0, 4)).toBe(null);
  expect(stepIndex(null, -1, 5)).toBe(4);
  expect(stepIndex(null, 1, 5)).toBe(0);
  expect(stepIndex(4, 1, 5)).toBe(4);
  expect(stepIndex(0, -1, 5)).toBe(0);
  expect(stepIndex(null, 1, 0)).toBe(null);
});
