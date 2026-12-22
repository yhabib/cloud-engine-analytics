// Engagement beacons: stored per site, day and path only for a path that has a page view today;
// they change no count; returned by stats; deleted with the site data.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { beacon, headWasm, identities, installCanister, startPic, okOf } from "./setup.mjs";

// See delete.test.mjs: every test file needs its own PocketIC port file.
Object.defineProperty(process, "ppid", {
  value: process.pid,
  writable: true,
  enumerable: true,
  configurable: true,
});
assert.equal(process.ppid, process.pid, "could not override process.ppid for a per-process PocketIC server");

const SITE = "eng";
const ORIGIN = "https://eng.example";
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const ids = identities();

let pic;
let actor;
let day;

function asCaller(name) {
  actor.setIdentity(ids[name]);
  return actor;
}
const send = (body) => {
  asCaller("anonymous");
  return beacon(actor, { site: SITE, origin: ORIGIN, ip: "203.0.113.20", userAgent: UA, body });
};
const stats = async () => okOf(await asCaller("owner").stats(SITE, day - 1n, day + 1n));

before(async () => {
  pic = await startPic();
  ({ actor } = await installCanister(pic, await headWasm()));
  day = BigInt(await pic.getTime()) / 86_400_000n;
  asCaller("controller");
  okOf(await actor.add_owner(ids.owner.getPrincipal()));
  asCaller("owner");
  okOf(await actor.add_site(SITE, [ORIGIN]));
});
after(async () => {
  await pic?.tearDown();
});

test("engagement beacons add up for a path with a page view and change no count", async () => {
  assert.equal(await send("n=pageview&p=%2Fa"), 204);
  assert.equal(await send("n=engagement&p=%2Fa&e=10&d=40&i=1"), 204);
  assert.equal(await send("n=engagement&p=%2Fa&e=5&d=20"), 204);
  // A path without a page view today stores nothing and adds no key.
  assert.equal(await send("n=engagement&p=%2Fnever&e=10&d=10&i=1"), 204);
  // A bad value is a 400.
  assert.equal(await send("n=engagement&p=%2Fa&e=3601&d=10"), 400);

  const s = await stats();
  assert.deepEqual(
    s.engagement.map((r) => ({
      key: r.key,
      seconds: Number(r.seconds),
      depth: Number(r.depth),
      count: Number(r.count),
    })),
    [{ key: "/a", seconds: 15, depth: 60, count: 1 }],
  );
  assert.equal(Number(s.total.views), 1);
  assert.equal(s.events.length, 0);
  assert.deepEqual(
    s.paths.map((r) => r.key),
    ["/a"],
  );
  const raw = okOf(await asCaller("owner").raw_hit_days(SITE));
  assert.equal(
    raw.reduce((n, d) => n + Number(d.rows), 0),
    1,
  );
});

test("each page view with its one beacon counts one time, and index.html is the folder", async () => {
  const row = async () => (await stats()).engagement.find((r) => r.key === "/docs/");
  // What tracker.auto.js sends for two page views of one page.
  assert.equal(await send("n=&p=%2Fdocs%2F"), 204);
  assert.equal(await send("n=engagement&p=%2Fdocs%2F&e=30&d=80&i=1"), 204);
  assert.equal(await send("n=&p=%2Fdocs%2Findex.html"), 204);
  assert.equal(await send("n=engagement&p=%2Fdocs%2Findex.html&e=10&d=40&i=1"), 204);
  const r = await row();
  assert.deepEqual([r.seconds, r.depth, r.count].map(Number), [40, 120, 2]);
  assert.equal(Number((await stats()).paths.find((p) => p.key === "/docs/").views), 2);
});

test("delete_site_data removes the engagement", async () => {
  okOf(await asCaller("owner").delete_site_data(SITE));
  assert.deepEqual((await stats()).engagement, []);
});
