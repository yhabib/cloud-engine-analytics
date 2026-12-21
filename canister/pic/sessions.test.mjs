// Sessions: the page views of one visitor within 30 minutes are one session, also on different paths.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { headWasm, identities, installCanister, startPic, beacon, okOf } from "./setup.mjs";

// One PocketIC server per process, see inspect.test.mjs.
Object.defineProperty(process, "ppid", {
  value: process.pid,
  writable: true,
  enumerable: true,
  configurable: true,
});
assert.equal(process.ppid, process.pid, "could not override process.ppid for a per-process PocketIC server");

const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const START = Date.UTC(2026, 2, 10, 12, 0, 0);
const MINUTE = 60_000;
const DAY = BigInt(Math.floor(START / 86_400_000));
const PLUS1 = [{ from: 0n, minutes: 60n }];

const ids = identities();
let pic;
let actor;
const origin = (site) => `https://${site}.example`;
const view = async (site, ip, ms, path) => {
  await pic.setTime(ms);
  await pic.tick();
  const body = `n=pageview&p=${encodeURIComponent(path)}`;
  assert.equal(await beacon(actor, { site, origin: origin(site), ip, userAgent: USER_AGENT, body }), 204);
};
const total = async (site) => {
  const { total: t } = okOf(await actor.stats(site, DAY, DAY));
  return {
    views: Number(t.views),
    visitors: Number(t.visitors),
    sessions: Number(t.sessions),
    bounces: Number(t.bounces),
  };
};

before(async () => {
  pic = await startPic();
  await pic.setTime(START);
  await pic.tick();
  ({ actor } = await installCanister(pic, await headWasm()));
  actor.setIdentity(ids.controller);
  okOf(await actor.add_owner(ids.owner.getPrincipal()));
  actor.setIdentity(ids.owner);
  for (const site of ["utc", "zoned", "gap", "moved"]) okOf(await actor.add_site(site, [origin(site)]));
  okOf(await actor.set_site_time_zone("zoned", "Europe/Zurich", PLUS1));
});
after(async () => {
  await pic?.tearDown();
});

test("two page views of one visitor on different paths are one session and no bounce", async () => {
  await view("utc", "192.0.2.1", START + MINUTE, "/");
  assert.deepEqual(await total("utc"), { views: 1, visitors: 1, sessions: 1, bounces: 1 });
  await view("utc", "192.0.2.1", START + 2 * MINUTE, "/settings");
  assert.deepEqual(await total("utc"), { views: 2, visitors: 1, sessions: 1, bounces: 0 });
});

test("the same holds for a site with a time zone", async () => {
  await view("zoned", "192.0.2.1", START + 3 * MINUTE, "/");
  await view("zoned", "192.0.2.1", START + 4 * MINUTE, "/home");
  await view("zoned", "192.0.2.1", START + 5 * MINUTE, "/settings");
  assert.deepEqual(await total("zoned"), { views: 3, visitors: 1, sessions: 1, bounces: 0 });
});

test("a page view more than 30 minutes later starts a second session of the same visitor", async () => {
  await view("gap", "192.0.2.1", START + 6 * MINUTE, "/");
  await view("gap", "192.0.2.1", START + 37 * MINUTE, "/settings");
  assert.deepEqual(await total("gap"), { views: 2, visitors: 1, sessions: 2, bounces: 2 });
});

test("a visitor whose IP changes between two page views counts as two visitors and two bounces", async () => {
  await view("moved", "192.0.2.1", START + 40 * MINUTE, "/");
  await view("moved", "198.51.100.7", START + 41 * MINUTE, "/settings");
  assert.deepEqual(await total("moved"), { views: 2, visitors: 2, sessions: 2, bounces: 2 });
});
