import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveCanisterId, readCanisterEnv, isCanisterId } from "./canister-id.js";
import { CANISTER_ID_PATTERN } from "@cloud-engine-analytics/shared/canister-id-pattern.js";

const Q = "rrkah-fqaaa-aaaaa-aaaaq-cai";
const B = "ryjl3-tyaaa-aaaaa-aaaba-cai";
const E = "qoctq-giaaa-aaaaa-aaaea-cai";
const env = { "PUBLIC_CANISTER_ID:analytics": E };

test("query wins", () => {
  assert.equal(resolveCanisterId({ search: `?canister=${Q}`, built: B, env }), Q);
});
test("built wins over env", () => {
  assert.equal(resolveCanisterId({ search: "", built: B, env }), B);
});
test("env alone", () => {
  assert.equal(resolveCanisterId({ search: "", built: "", env }), E);
});
test("invalid and empty are skipped", () => {
  assert.equal(
    resolveCanisterId({ search: "?canister=nope", built: "  ", env }),
    E,
  );
  assert.equal(resolveCanisterId({ search: `?canister=${Q}1`, built: ` ${B} `, env }), B);
});
test("null when nothing valid", () => {
  assert.equal(resolveCanisterId({ search: "", built: "", env: {} }), null);
  assert.equal(
    resolveCanisterId({ search: "?canister=", built: "x", env: { "PUBLIC_CANISTER_ID:analytics": "bad" } }),
    null,
  );
});
test("readCanisterEnv is {} in Node", () => {
  assert.deepEqual(readCanisterEnv(), {});
});

test("isCanisterId accepts a canister id and rejects other text", () => {
  assert.equal(isCanisterId(Q), true);
  for (const t of ["example", "stats", "localhost", ""]) assert.equal(isCanisterId(t), false);
});

test("CANISTER_ID_PATTERN accepts canister ids and rejects other text", () => {
  for (const ok of ["aaaaa-bbbbb-ccccc-ddddd-cai", Q]) assert.ok(CANISTER_ID_PATTERN.test(ok), ok);
  for (const bad of ["", "example", "AAAAA-bbbbb-cai", ` ${Q}`]) assert.ok(!CANISTER_ID_PATTERN.test(bad), bad);
});
