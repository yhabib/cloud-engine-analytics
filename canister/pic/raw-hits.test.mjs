// raw_hit_days: one row for each accepted page view and event, owner-only, deleted with the site.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { beacon, headWasm, identities, installCanister, startPic, okOf } from "./setup.mjs";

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

const A = "site-a";
const B = "site-b";
const ORIGIN_A = ["https://a.example"];
const ORIGIN_B = ["https://b.example"];
const ids = identities();
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

let pic;
let actor;
let day;

function asCaller(name) {
  actor.setIdentity(ids[name]);
  return actor;
}
async function send(site, origin, ip, body, userAgent = UA) {
  asCaller("anonymous");
  return beacon(actor, { site, origin, ip, userAgent, body });
}
async function rows(site) {
  return okOf(await asCaller("owner").raw_hit_days(site)).map((d) => ({
    day: d.day,
    rows: Number(d.rows),
    full: d.full,
  }));
}

before(async () => {
  pic = await startPic();
  ({ actor } = await installCanister(pic, await headWasm()));
  day = BigInt(await pic.getTime()) / 86_400_000n;
  asCaller("controller");
  okOf(await actor.add_owner(ids.owner.getPrincipal()));
  asCaller("owner");
  okOf(await actor.add_site(A, ORIGIN_A));
  okOf(await actor.add_site(B, ORIGIN_B));
});
after(async () => {
  await pic?.tearDown();
});

test("no beacon, no day", async () => {
  assert.deepEqual(await rows(A), []);
});

test("beacons of two visitors give one day with the right row count", async () => {
  assert.equal(await send(A, ORIGIN_A[0], "203.0.113.10", "n=pageview&p=%2F"), 204);
  assert.equal(await send(A, ORIGIN_A[0], "203.0.113.11", "n=pageview&p=%2Fdocs"), 204);
  assert.equal(await send(A, ORIGIN_A[0], "203.0.113.10", "n=signup&v=plug&p=%2F"), 204);
  assert.equal(await send(B, ORIGIN_B[0], "203.0.113.12", "n=pageview&p=%2F"), 204);
  assert.deepEqual(await rows(A), [{ day, rows: 3, full: false }]);
  assert.deepEqual(await rows(B), [{ day, rows: 1, full: false }]);
});

test("a non-owner gets err not an owner", async () => {
  for (const who of ["anonymous", "controller"]) {
    const r = await asCaller(who).raw_hit_days(A);
    assert.deepEqual(r, { err: "not an owner" }, who);
  }
});

test("a bot or a rejected beacon adds no row", async () => {
  const before = await rows(A);
  assert.equal(
    await send(A, ORIGIN_A[0], "203.0.113.20", "n=pageview&p=%2F", "Googlebot/2.1 (+http://www.google.com/bot.html)"),
    204,
  );
  assert.equal(await send(A, ORIGIN_A[0], "203.0.113.22", "n=%zz"), 400);
  assert.deepEqual(await rows(A), before);
});

test("delete_site_data removes the rows of the site and keeps the other site", async () => {
  okOf(await asCaller("owner").delete_site_data(A));
  assert.deepEqual(await rows(A), []);
  assert.equal((await rows(B)).length, 1);
});

test("remove_site removes the rows of the site and keeps the other site", async () => {
  assert.equal(await send(A, ORIGIN_A[0], "203.0.113.30", "n=pageview&p=%2F"), 204);
  assert.deepEqual(await rows(A), [{ day, rows: 1, full: false }]);
  okOf(await asCaller("owner").remove_site(A));
  assert.deepEqual(await rows(A), []);
  assert.deepEqual(await rows(B), [{ day, rows: 1, full: false }]);
});
