import { describe, expect, test } from "vitest";
import { isCanisterId, pageCanisterId, readCanisterEnv, resolveCanisterId } from "./canister-id.ts";
import { CANISTER_ID_PATTERN } from "./shared.ts";

const Q = "rrkah-fqaaa-aaaaa-aaaaq-cai";
const B = "ryjl3-tyaaa-aaaaa-aaaba-cai";
const E = "qoctq-giaaa-aaaaa-aaaea-cai";
const env = { "PUBLIC_CANISTER_ID:analytics": E };

describe("resolveCanisterId", () => {
  test("query wins", () => {
    expect(resolveCanisterId({ search: `?canister=${Q}`, built: B, env })).toBe(Q);
  });
  test("built wins over env", () => {
    expect(resolveCanisterId({ search: "", built: B, env })).toBe(B);
  });
  test("env alone", () => {
    expect(resolveCanisterId({ search: "", built: "", env })).toBe(E);
  });
  test("invalid and empty are skipped", () => {
    expect(resolveCanisterId({ search: "?canister=nope", built: "  ", env })).toBe(E);
    expect(resolveCanisterId({ search: `?canister=${Q}1`, built: ` ${B} `, env })).toBe(B);
  });
  test("null when nothing valid", () => {
    expect(resolveCanisterId({ search: "", built: "", env: {} })).toBeNull();
    expect(
      resolveCanisterId({ search: "?canister=", built: "x", env: { "PUBLIC_CANISTER_ID:analytics": "bad" } }),
    ).toBeNull();
    expect(resolveCanisterId()).toBeNull();
  });
});

test("readCanisterEnv is {} in Node", () => {
  expect(readCanisterEnv()).toEqual({});
});

test("pageCanisterId is null without a page", () => {
  expect(pageCanisterId()).toBeNull();
});

test("isCanisterId accepts a canister id and rejects other text", () => {
  expect(isCanisterId(Q)).toBe(true);
  for (const t of ["example", "stats", "localhost", ""]) expect(isCanisterId(t)).toBe(false);
});

test("CANISTER_ID_PATTERN accepts canister ids and rejects other text", () => {
  for (const ok of ["aaaaa-bbbbb-ccccc-ddddd-cai", Q]) expect(CANISTER_ID_PATTERN.test(ok), ok).toBe(true);
  for (const bad of ["", "example", "AAAAA-bbbbb-cai", ` ${Q}`]) expect(CANISTER_ID_PATTERN.test(bad), bad).toBe(false);
});
