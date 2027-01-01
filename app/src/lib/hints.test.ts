import { expect, test } from "vitest";
import { isViewer } from "./hints.ts";

const signedIn = { ready: true, signedIn: true };

test("an identity is a viewer only after the answer of the canister", () => {
  expect(isViewer(signedIn, undefined, null)).toBeUndefined();
  expect(isViewer(signedIn, true, null)).toBe(false);
  expect(isViewer(signedIn, false, true)).toBe(true);
  expect(isViewer(signedIn, false, null)).toBe(true);
  // No owner yet: Settings has the setup code step.
  expect(isViewer(signedIn, false, false)).toBe(false);
});

test("a signed-out visitor is no viewer, and before the auth is ready nothing is known", () => {
  expect(isViewer({ ready: true, signedIn: false }, false, true)).toBe(false);
  expect(isViewer({ ready: false, signedIn: false }, false, true)).toBeUndefined();
});
