// delete_site_data and remove_site wipe the data of one site and leave the other sites alone.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { idlFactory } from "../../shared/api.ts";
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

let pic;
let actor;
let statsActor;
let day;
let hour;

function asCaller(name) {
  actor.setIdentity(ids[name]);
  return actor;
}
async function sendView(site, origin, ip) {
  asCaller("anonymous");
  const status = await beacon(actor, {
    site,
    origin,
    ip,
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
    body: "n=pageview&p=%2F",
  });
  assert.equal(status, 204);
}

// The views of one site as every read method reports them.
async function views(site) {
  const a = asCaller("owner");
  const rt = okOf(await a.realtime(site));
  const stats = okOf(await statsActor.stats(site, day - 1n, day + 1n));
  return {
    stats: Number(stats.total.views),
    durations: stats.durations,
    hourly: okOf(await a.hourly(site, hour - 1n, hour + 1n)).map((r) => Number(r.views)),
    live: Number(okOf(await a.live(site))),
    realtimeLive: Number(rt.live),
    minutes: rt.minutes.map((m) => Number(m.views)),
  };
}
function assertEmpty(v, what) {
  assert.equal(v.stats, 0, `${what}: stats`);
  assert.deepEqual(v.durations, [], `${what}: durations`);
  assert.ok(
    v.hourly.every((n) => n === 0),
    `${what}: hourly ${v.hourly}`,
  );
  assert.equal(v.live, 0, `${what}: live`);
  assert.equal(v.realtimeLive, 0, `${what}: realtime.live`);
  assert.ok(
    v.minutes.every((n) => n === 0),
    `${what}: realtime minutes ${v.minutes}`,
  );
}
function assertTwoViews(v, what) {
  assert.equal(v.stats, 2, `${what}: stats`);
  assert.equal(
    v.hourly.reduce((x, y) => x + y, 0),
    2,
    `${what}: hourly`,
  );
  assert.equal(v.live, 1, `${what}: live`);
}

before(async () => {
  pic = await startPic();
  await pic.setTime(Date.UTC(2026, 2, 10, 12));
  await pic.tick();
  const installed = await installCanister(pic, await headWasm());
  actor = installed.actor;
  statsActor = pic.createActor({ idlFactory, canisterId: installed.canisterId });
  statsActor.setIdentity(ids.owner);
  const ms = BigInt(await pic.getTime());
  day = ms / 86_400_000n;
  hour = ms / 3_600_000n;

  asCaller("controller");
  okOf(await actor.add_owner(ids.owner.getPrincipal()));
  asCaller("owner");
  okOf(await actor.add_site(A, ORIGIN_A));
  okOf(await actor.add_site(B, ORIGIN_B));
  await sendView(A, ORIGIN_A[0], "203.0.113.10");
  await sendView(B, ORIGIN_B[0], "203.0.113.11");
  await pic.advanceTime(5_000);
  await pic.tick();
  await sendView(A, ORIGIN_A[0], "203.0.113.10");
  await sendView(B, ORIGIN_B[0], "203.0.113.11");
});
after(async () => {
  await pic?.tearDown();
});

test("delete_site_data empties site A, keeps the site and leaves site B alone", async () => {
  const beforeA = await views(A);
  const beforeB = await views(B);
  assertTwoViews(beforeA, "A before");
  assertTwoViews(beforeB, "B before");
  assert.deepEqual(beforeA.durations, [{ day, seconds: 5n }], "A before: durations");
  assert.deepEqual(beforeB.durations, [{ day, seconds: 5n }], "B before: durations");

  okOf(await asCaller("owner").delete_site_data(A));

  assertEmpty(await views(A), "A after delete_site_data");
  const list = okOf(await asCaller("owner").list_sites());
  assert.ok(
    list.some((s) => s.id === A),
    "A is still listed",
  );
  const afterB = await views(B);
  assertTwoViews(afterB, "B after");
  assert.deepEqual(afterB.durations, beforeB.durations, "B after: durations");
});

test("remove_site then add_site again starts site A from zero", async () => {
  await sendView(A, ORIGIN_A[0], "203.0.113.12");
  const beforeA = await views(A);
  const beforeB = await views(B);
  assert.equal(beforeA.stats, 1, "A has the new view");
  assert.deepEqual(beforeA.durations, [{ day, seconds: 0n }], "A before removal: durations");

  okOf(await asCaller("owner").remove_site(A));
  okOf(await asCaller("owner").add_site(A, ORIGIN_A));

  assertEmpty(await views(A), "A after remove_site and add_site");
  const afterB = await views(B);
  assertTwoViews(afterB, "B after");
  assert.deepEqual(afterB.durations, beforeB.durations, "B after: durations");
  await sendView(A, ORIGIN_A[0], "203.0.113.12");
  assert.deepEqual((await views(A)).durations, [{ day, seconds: 0n }], "A after the first new view: durations");
});
