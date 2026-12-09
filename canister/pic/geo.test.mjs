// The owner upload of the IP-to-country table: geo_begin, geo_chunk, geo_commit, geo_info.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { headWasm, identities, installCanister, startPic, trapMessage, okOf, errOf } from "./setup.mjs";

// One PocketIC server per process, see inspect.test.mjs.
Object.defineProperty(process, "ppid", {
  value: process.pid,
  writable: true,
  enumerable: true,
  configurable: true,
});
assert.equal(process.ppid, process.pid, "could not override process.ppid for a per-process PocketIC server");

const fixture = readFileSync(join(import.meta.dirname, "..", "test", "fixtures", "geo.mo"), "utf8");
const field = (name) => fixture.match(new RegExp(`public let ${name} : Text = "([^"]*)";`))[1];
const table = Uint8Array.from(Buffer.from(field("table"), "hex"));
const sha = Uint8Array.from(Buffer.from(field("sha256"), "hex"));
assert.equal(table.length, 92);
const part1 = table.slice(0, 40);
const part2 = table.slice(40);

const ids = identities();
let pic;
let actor;
const asCaller = (name) => {
  actor.setIdentity(ids[name]);
  return actor;
};
const info = async () => {
  const i = await actor.geo_info();
  return {
    version: i.version,
    ipv4Records: Number(i.ipv4Records),
    ipv6Records: Number(i.ipv6Records),
    bytes: Number(i.bytes),
  };
};
const EMPTY = { version: "", ipv4Records: 0, ipv6Records: 0, bytes: 0 };
const FIXTURE = (version) => ({ version, ipv4Records: 5, ipv6Records: 5, bytes: 80 });

async function upload(version, hash = sha) {
  asCaller("owner");
  okOf(await actor.geo_begin(version));
  okOf(await actor.geo_chunk(0n, part1));
  okOf(await actor.geo_chunk(1n, part2));
  return actor.geo_commit(hash);
}

before(async () => {
  pic = await startPic();
  ({ actor } = await installCanister(pic, await headWasm()));
  asCaller("controller");
  okOf(await actor.add_owner(ids.owner.getPrincipal()));
});
after(async () => {
  await pic?.tearDown();
});

test("geo_info is empty on a new canister, for anyone", async () => {
  asCaller("anonymous");
  assert.deepEqual(await info(), EMPTY);
});

for (const who of ["anonymous", "stranger", "controller"]) {
  test(`the upload methods are rejected by inspect for ${who} and change nothing`, async () => {
    const a = asCaller(who);
    for (const call of [() => a.geo_begin("2026-12"), () => a.geo_chunk(0n, part1), () => a.geo_commit(sha)]) {
      const msg = await trapMessage(Promise.resolve(call()));
      assert.ok(msg.includes("not an owner"), msg);
    }
    assert.deepEqual(await info(), EMPTY);
    // no pending upload was created either
    assert.equal(errOf(await asCaller("owner").geo_commit(sha)), "no geo upload");
  });
}

test("the owner uploads the fixture table in two chunks", async () => {
  okOf(await upload("2026-12"));
  assert.deepEqual(await info(), FIXTURE("2026-12"));
});

test("a wrong sha256 keeps the previous table", async () => {
  const wrong = new Uint8Array(32);
  assert.equal(errOf(await upload("2027-01", wrong)), "geo sha256 mismatch");
  assert.deepEqual(await info(), FIXTURE("2026-12"));
  // the pending upload was cleared by the commit
  assert.equal(errOf(await actor.geo_commit(sha)), "no geo upload");
});

test("a refused chunk keeps the pending upload", async () => {
  asCaller("owner");
  okOf(await actor.geo_begin("2027-01"));
  okOf(await actor.geo_chunk(0n, part1));
  assert.equal(errOf(await actor.geo_chunk(5n, part2)), "unexpected geo chunk index");
  okOf(await actor.geo_chunk(1n, part2));
  okOf(await actor.geo_commit(sha));
  assert.deepEqual(await info(), FIXTURE("2027-01"));
});

test("an invalid version is refused", async () => {
  assert.equal(errOf(await asCaller("owner").geo_begin("2026-13")), "invalid geo version");
});

test("a second upload with another version replaces the table", async () => {
  okOf(await upload("2027-02"));
  assert.deepEqual(await info(), FIXTURE("2027-02"));
});
