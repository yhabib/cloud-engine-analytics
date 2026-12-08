// Site time zone: set by an owner, read back, validated, kept over an upgrade, dropped by remove_site.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { headWasm, identities, idlFactory, installCanister, startPic, errOf, upgradeCanister, okOf } from "./setup.mjs";

// @dfinity/pic names the PocketIC port file after process.ppid, and every test file is a child of
// the same `node --test` process, so all files would share one server and the first tearDown would
// kill it for the others. Give this process its own port file. Remove once startPic() starts one
// server per process.
Object.defineProperty(process, "ppid", {
  value: process.pid,
  writable: true,
  enumerable: true,
  configurable: true,
});
assert.equal(process.ppid, process.pid, "could not override process.ppid for a per-process PocketIC server");

const SITE = "zone-site";
const OTHER = "zone-other";
const ORIGIN = "https://zone.example";
const START = Date.UTC(2026, 2, 10, 12, 0, 0);
const START_S = BigInt(START / 1000);
const ZURICH = [
  { from: 0n, minutes: 60n },
  { from: 1_774_746_000n, minutes: 120n },
  { from: 1_792_890_000n, minutes: 60n },
];
const UTC_DEFAULT = { zone: "UTC", offsets: [{ from: 0n, minutes: 0n }], setAt: [] };

let pic;
let actor;
let canisterId;
let wasm;

before(async () => {
  wasm = await headWasm();
  pic = await startPic();
  await pic.setTime(START);
  await pic.tick();
  ({ actor, canisterId } = await installCanister(pic, wasm));
  const { controller, owner } = identities();
  actor.setIdentity(controller);
  okOf(await actor.add_owner(owner.getPrincipal()));
  actor.setIdentity(owner);
  okOf(await actor.add_site(SITE, [ORIGIN]));
  okOf(await actor.add_site(OTHER, ["https://other.example"]));
});

after(async () => {
  await pic?.tearDown();
});

const read = async (a = actor, site = SITE) => okOf(await a.site_time_zone(site));

test("a site without an entry is in UTC", async () => {
  assert.deepEqual(await read(), UTC_DEFAULT);
});

test("an owner sets a zone and reads it back with the time of the call", async () => {
  okOf(await actor.set_site_time_zone(SITE, "Europe/Zurich", ZURICH));
  const got = await read();
  assert.equal(got.zone, "Europe/Zurich");
  assert.deepEqual(got.offsets, ZURICH);
  assert.equal(got.setAt.length, 1);
  // the canister time of the call: the PocketIC time as it was set, plus the few rounds that ran since
  const ns = got.setAt[0];
  const startNs = BigInt(START) * 1_000_000n;
  assert.ok(ns >= startNs && ns < startNs + 1_000_000_000n, `setAt ${ns}`);
  assert.deepEqual(await read(actor, OTHER), UTC_DEFAULT);
});

test("setAt is the PocketIC time in nanoseconds", async () => {
  await pic.setTime(START + 3_600_000);
  await pic.tick();
  okOf(await actor.set_site_time_zone(OTHER, "Asia/Kathmandu", [{ from: START_S, minutes: 345n }]));
  const got = await read(actor, OTHER);
  const expected = BigInt(START + 3_600_000) * 1_000_000n;
  assert.ok(got.setAt[0] >= expected && got.setAt[0] < expected + 1_000_000_000n, `setAt ${got.setAt[0]}`);
});

test("an unknown site gets the unknown site text", async () => {
  assert.match(errOf(await actor.set_site_time_zone("nope", "Europe/Zurich", ZURICH)), /^unknown site$/);
});

test("invalid calls return their text and leave the entry unchanged", async () => {
  const before = await read();
  const future = START_S + 10_000n;
  const cases = [
    ["", ZURICH, "invalid time zone"],
    ["z".repeat(65), ZURICH, "invalid time zone"],
    ["Europe/Zurich", [], "invalid offsets"],
    ["Europe/Zurich", Array.from({ length: 49 }, (_, i) => ({ from: BigInt(i), minutes: 0n })), "invalid offsets"],
    [
      "Europe/Zurich",
      [
        { from: 0n, minutes: 0n },
        { from: 0n, minutes: 60n },
      ],
      "invalid offsets",
    ],
    [
      "Europe/Zurich",
      [
        { from: 5n, minutes: 0n },
        { from: 3n, minutes: 60n },
      ],
      "invalid offsets",
    ],
    ["Europe/Zurich", [{ from: 0n, minutes: 841n }], "invalid offsets"],
    ["Europe/Zurich", [{ from: 0n, minutes: -841n }], "invalid offsets"],
    ["Europe/Zurich", [{ from: future, minutes: 60n }], "invalid offsets"],
  ];
  for (const [zone, offsets, text] of cases) {
    assert.equal(errOf(await actor.set_site_time_zone(SITE, zone, offsets)), text);
    assert.deepEqual(await read(), before);
  }
  // the zone is checked before the offsets
  assert.equal(errOf(await actor.set_site_time_zone(SITE, "", [])), "invalid time zone");
  // the limits themselves are accepted
  okOf(
    await actor.set_site_time_zone(OTHER, "z".repeat(64), [
      { from: 0n, minutes: -840n },
      { from: 1n, minutes: 840n },
    ]),
  );
});

test("a stranger cannot read the zone of a private site", async () => {
  actor.setIdentity(identities().anonymous);
  assert.equal(errOf(await actor.site_time_zone(SITE)), "not authorized");
  actor.setIdentity(identities().owner);
});

test("the entry survives an upgrade; delete_site_data keeps it; remove_site drops it", async () => {
  okOf(await actor.set_site_time_zone(SITE, "Europe/Zurich", ZURICH));
  const stored = await read();

  await upgradeCanister(pic, canisterId, wasm);
  const upgraded = pic.createActor({ idlFactory, canisterId });
  upgraded.setIdentity(identities().owner);
  assert.deepEqual(await read(upgraded), stored);

  okOf(await upgraded.delete_site_data(SITE));
  assert.deepEqual(await read(upgraded), stored);

  okOf(await upgraded.remove_site(SITE));
  okOf(await upgraded.add_site(SITE, [ORIGIN]));
  assert.deepEqual(await read(upgraded), UTC_DEFAULT);
});
