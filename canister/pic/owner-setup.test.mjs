// The setup code: the canister writes it to its log while it has no owner, and the person who
// enters it becomes the first owner.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createIdentity } from "@dfinity/pic";
import {
  errOf,
  headWasm,
  identities,
  installCanister,
  okOf,
  runTimers,
  setupCodes,
  startPic,
  trapMessage,
  upgradeCanister,
} from "./setup.mjs";
import { baseWasm } from "./base.mjs";

// See access.test.mjs: one PocketIC server for each test process.
Object.defineProperty(process, "ppid", { value: process.pid, writable: true, enumerable: true, configurable: true });

const INVALID = "invalid setup code";
const WRONG = "0000-0000-0000-0000-0000-0000-0000-0000";
const second = createIdentity("analytics-pic-second");
const ids = identities();

let pic;
before(async () => {
  pic = await startPic();
});
after(async () => {
  await pic?.tearDown();
});

async function fresh() {
  const { actor, canisterId } = await installCanister(pic, await headWasm());
  await runTimers(pic);
  const as = (identity) => {
    actor.setIdentity(identity);
    return actor;
  };
  return { as, canisterId };
}

test("a fresh install writes one code, and only a controller can read the log", async () => {
  const { as, canisterId } = await fresh();
  const codes = await setupCodes(pic, canisterId);
  assert.equal(codes.length, 1);
  assert.match(codes[0], /^[0-9a-f]{4}(-[0-9a-f]{4}){7}$/);
  assert.equal(await as(ids.anonymous).has_owner(), false);
  await assert.rejects(pic.fetchCanisterLogs({ canisterId, sender: ids.stranger.getPrincipal() }));
});

test("two installs get different codes", async () => {
  const a = await fresh();
  const b = await fresh();
  assert.notEqual((await setupCodes(pic, a.canisterId))[0], (await setupCodes(pic, b.canisterId))[0]);
});

test("a wrong code fails with one text, and the correct code works one time", async () => {
  const { as, canisterId } = await fresh();
  const [code] = await setupCodes(pic, canisterId);
  // near to correct: one character differs
  const near = code.slice(0, -1) + (code.endsWith("0") ? "1" : "0");
  for (const wrong of [WRONG, near, "", "setup", code.slice(0, 20), `${code}-0000`]) {
    assert.equal(errOf(await as(ids.stranger).claim_owner(wrong)), INVALID, wrong);
  }
  // too long for inspect
  assert.ok((await trapMessage(as(ids.stranger).claim_owner("0".repeat(200)))).includes(INVALID));
  assert.ok((await trapMessage(as(ids.anonymous).claim_owner(code))).includes(INVALID));
  assert.equal(await as(ids.stranger).has_owner(), false);
  assert.ok(errOf(await as(ids.stranger).get_owners()).includes("not authorized"));

  okOf(await as(ids.stranger).claim_owner(code.toUpperCase().replaceAll("-", " ")));
  assert.equal(await as(ids.anonymous).has_owner(), true);
  assert.deepEqual(okOf(await as(ids.stranger).get_owners()).map(String), [ids.stranger.getPrincipal().toText()]);

  // the code stopped: inspect refuses the call
  assert.ok((await trapMessage(as(second).claim_owner(code))).includes(INVALID));
  assert.ok((await trapMessage(as(second).print_setup_code())).includes(INVALID));
  await runTimers(pic);
  assert.equal((await setupCodes(pic, canisterId)).length, 1);
});

test("of two claims at the same time, one wins", async () => {
  const { canisterId } = await fresh();
  const [code] = await setupCodes(pic, canisterId);
  const { idlFactory } = await import("./setup.mjs");
  const a = pic.createActor({ idlFactory, canisterId });
  const b = pic.createActor({ idlFactory, canisterId });
  a.setIdentity(ids.stranger);
  b.setIdentity(second);
  const results = await Promise.allSettled([a.claim_owner(code), b.claim_owner(code)]);
  const won = results.filter((r) => r.status === "fulfilled" && "ok" in r.value);
  assert.equal(won.length, 1);
  a.setIdentity(ids.controller);
  assert.equal(okOf(await a.get_owners()).length, 1);
});

test("an owner that a controller adds stops the code", async () => {
  const { as, canisterId } = await fresh();
  const [code] = await setupCodes(pic, canisterId);
  okOf(await as(ids.controller).add_owner(ids.owner.getPrincipal()));
  assert.ok((await trapMessage(as(ids.stranger).claim_owner(code))).includes(INVALID));
  assert.deepEqual(okOf(await as(ids.owner).get_owners()).map(String), [ids.owner.getPrincipal().toText()]);
});

test("an upgrade of a canister with an owner writes nothing", async () => {
  const { as, canisterId } = await fresh();
  okOf(await as(ids.controller).add_owner(ids.owner.getPrincipal()));
  const before = await pic.fetchCanisterLogs({ canisterId, sender: ids.controller.getPrincipal() });
  await upgradeCanister(pic, canisterId, await headWasm());
  await runTimers(pic);
  const after = await pic.fetchCanisterLogs({ canisterId, sender: ids.controller.getPrincipal() });
  assert.equal(after.length, before.length);
  assert.equal((await setupCodes(pic, canisterId)).length, 1);
});

test("an upgrade of a canister without an owner keeps the code and writes it again", async () => {
  const { as, canisterId } = await fresh();
  const [code] = await setupCodes(pic, canisterId);
  await upgradeCanister(pic, canisterId, await headWasm());
  await runTimers(pic);
  assert.deepEqual(await setupCodes(pic, canisterId), [code, code]);
  okOf(await as(ids.stranger).claim_owner(code));
});

test("an old build without an owner gets a code on the upgrade", { timeout: 900_000 }, async () => {
  const old = await baseWasm({ name: "migration", ref: "7585f3fbe528deb8625824a57a5997327272743f" });
  const { actor, canisterId } = await installCanister(pic, old);
  await runTimers(pic);
  assert.deepEqual(await setupCodes(pic, canisterId), []);
  await upgradeCanister(pic, canisterId, await headWasm());
  await runTimers(pic);
  const codes = await setupCodes(pic, canisterId);
  assert.equal(codes.length, 1);
  actor.setIdentity(ids.stranger);
  okOf(await actor.claim_owner(codes[0]));
  assert.equal(await actor.has_owner(), true);
});

test("when a controller removes all owners, a new code is made and the old one stays dead", async () => {
  const { as, canisterId } = await fresh();
  const [first] = await setupCodes(pic, canisterId);
  okOf(await as(ids.stranger).claim_owner(first));
  okOf(await as(ids.controller).set_owners([]));
  await runTimers(pic);
  const codes = await setupCodes(pic, canisterId);
  assert.equal(codes.length, 2);
  assert.notEqual(codes[1], first);
  assert.equal(await as(ids.anonymous).has_owner(), false);
  assert.equal(errOf(await as(second).claim_owner(first)), INVALID);
  okOf(await as(second).claim_owner(codes[1]));
  assert.deepEqual(okOf(await as(second).get_owners()).map(String), [second.getPrincipal().toText()]);
});

test("print_setup_code writes the same code again, one time in a minute at most", async () => {
  const { as, canisterId } = await fresh();
  const [code] = await setupCodes(pic, canisterId);
  assert.ok((await trapMessage(as(ids.anonymous).print_setup_code())).includes(INVALID));
  okOf(await as(ids.stranger).print_setup_code());
  assert.deepEqual(await setupCodes(pic, canisterId), [code]);
  await pic.advanceTime(61_000);
  await pic.tick();
  okOf(await as(ids.stranger).print_setup_code());
  okOf(await as(ids.stranger).print_setup_code());
  assert.deepEqual(await setupCodes(pic, canisterId), [code, code]);
});
