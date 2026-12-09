// filtered_stats: totals, days, lists, events and firstDay of the raw hits, with and without filters.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { beacon, headWasm, idlFactoryWithRecut, identities, installCanister, startPic, errOf, okOf } from "./setup.mjs";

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

const SITE = "filtered-site";
const ORIGIN = "https://filtered.example";
const DESKTOP = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const MOBILE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const START = Date.UTC(2026, 2, 10, 12, 0, 0);
const DAY = BigInt(Math.floor(START / 86_400_000));

let pic;
let actor;
let canisterId;

const send = (ip, body, userAgent = DESKTOP) => beacon(actor, { site: SITE, origin: ORIGIN, ip, userAgent, body });
const filtered = async (filters, from = DAY, to = DAY) => okOf(await actor.filtered_stats(SITE, from, to, filters));
const count = (views, sessions, visitors, bounces) => ({ views, sessions, visitors, bounces });
const row = (key, views, visitors, sessions) => ({ key, views, visitors, sessions });
const page = (key, views, sessions, exits, bounces) => ({ key, views, sessions, exits, bounces });

before(async () => {
  pic = await startPic();
  await pic.setTime(START);
  await pic.tick();
  ({ actor, canisterId } = await installCanister(pic, await headWasm()));
  okOf(await actor.add_owner(identities().controller.getPrincipal()));
  okOf(await actor.add_site(SITE, [ORIGIN]));

  // v1 (desktop): / then /docs, then the event signup:pro in its session.
  // v2 (desktop): / then /docs.
  // v3 (mobile): / only (a bounce), and the event click.
  assert.equal(await send("10.0.0.1", "n=pageview&p=%2F"), 204);
  assert.equal(await send("10.0.0.1", "n=pageview&p=%2Fdocs"), 204);
  assert.equal(await send("10.0.0.1", "n=signup&v=pro&p=%2Fdocs"), 204);
  assert.equal(await send("10.0.0.2", "n=pageview&p=%2F"), 204);
  assert.equal(await send("10.0.0.2", "n=pageview&p=%2Fdocs"), 204);
  assert.equal(await send("10.0.0.3", "n=pageview&p=%2F", MOBILE), 204);
  assert.equal(await send("10.0.0.3", "n=click&p=%2F", MOBILE), 204);
});
after(async () => {
  await pic?.tearDown();
});

test("without a filter: total, days, firstDay, lists and events", async () => {
  const r = await filtered([]);
  assert.equal(r.site, SITE);
  assert.equal(r.from, DAY);
  assert.equal(r.to, DAY);
  assert.deepEqual(r.firstDay, [DAY]);
  assert.equal(r.partial, false);
  assert.deepEqual(r.total, count(5n, 3n, 3n, 1n));
  assert.deepEqual(r.days, [{ day: DAY, views: 5n, sessions: 3n, visitors: 3n, bounces: 1n }]);
  assert.equal(r.hours.length, 24);
  assert.equal(
    r.hours.reduce((n, h) => n + h.views, 0n),
    5n,
  );
  assert.deepEqual(r.paths, [row("/", 3n, 3n, 3n), row("/docs", 2n, 2n, 0n)]);
  assert.deepEqual(r.devices, [row("desktop", 4n, 2n, 2n), row("mobile", 1n, 1n, 1n)]);
  assert.deepEqual(r.events, [
    { name: "click", count: 1n, visitors: 1n },
    { name: "signup", count: 1n, visitors: 1n },
  ]);
  assert.deepEqual(r.pages, [page("/", 3n, 3n, 1n, 1n), page("/docs", 2n, 0n, 2n, 0n)]);
  assert.deepEqual(r.exitPages, [page("/docs", 2n, 0n, 2n, 0n), page("/", 3n, 3n, 1n, 1n)]);
});

test("the total, days and paths equal those of stats", async () => {
  const r = await filtered([]);
  const s = okOf(await actor.stats(SITE, DAY, DAY));
  assert.deepEqual(r.total, s.total);
  assert.deepEqual(r.days, s.days);
  assert.deepEqual(r.paths, s.paths);
});

test("a path filter", async () => {
  const r = await filtered([{ dimension: "path", keys: ["/docs"] }]);
  assert.deepEqual(r.total, count(2n, 2n, 2n, 0n));
  assert.deepEqual(r.paths, [row("/docs", 2n, 2n, 2n)]);
  assert.deepEqual(r.pages, [page("/docs", 2n, 2n, 2n, 0n)]);
  // the event rows hold the path of the page that sent them
  assert.deepEqual(r.events, [{ name: "signup", count: 1n, visitors: 1n }]);
  assert.deepEqual(r.firstDay, [DAY]);
});

test("two filters: path and device", async () => {
  const r = await filtered([
    { dimension: "path", keys: ["/"] },
    { dimension: "device", keys: ["mobile"] },
  ]);
  assert.deepEqual(r.total, count(1n, 1n, 1n, 1n));
  assert.deepEqual(r.paths, [row("/", 1n, 1n, 1n)]);
  assert.deepEqual(r.events, [{ name: "click", count: 1n, visitors: 1n }]);
});

test("an event filter keeps the sessions that hold the event", async () => {
  for (const key of ["signup", "signup:pro"]) {
    const r = await filtered([{ dimension: "event", keys: [key] }]);
    assert.deepEqual(r.total, count(2n, 1n, 1n, 0n), key);
    assert.deepEqual(r.paths, [row("/", 1n, 1n, 1n), row("/docs", 1n, 1n, 0n)], key);
    assert.deepEqual(r.events, [{ name: "signup", count: 1n, visitors: 1n }], key);
  }
  const none = await filtered([{ dimension: "event", keys: ["signup:free"] }]);
  assert.deepEqual(none.total, count(0n, 0n, 0n, 0n));
  assert.deepEqual(none.paths, []);
  assert.deepEqual(none.events, []);
});

test("a range after the data has no block rows but keeps firstDay", async () => {
  const r = await filtered([], DAY + 1n, DAY + 3n);
  assert.deepEqual(r.total, count(0n, 0n, 0n, 0n));
  assert.deepEqual(r.days, []);
  assert.deepEqual(r.paths, []);
  assert.deepEqual(r.firstDay, [DAY]);
});

test("an invalid filter gives err invalid filter", async () => {
  for (const filters of [
    [{ dimension: "nope", keys: ["x"] }],
    [{ dimension: "path", keys: [] }],
    [
      { dimension: "path", keys: ["/"] },
      { dimension: "path", keys: ["/docs"] },
    ],
    [{ dimension: "Path", keys: ["/"] }],
    [{ dimension: "path", keys: Array.from({ length: 65 }, (_, i) => `/p${i}`) }],
  ]) {
    assert.equal(errOf(await actor.filtered_stats(SITE, DAY, DAY, filters)), "invalid filter");
  }
  assert.equal(errOf(await actor.filtered_stats(SITE, DAY + 1n, DAY, [])), "invalid range");
});

test("an old 4-argument caller and recut null or false get the same result", async () => {
  const withRecut = pic.createActor({ idlFactory: idlFactoryWithRecut, canisterId });
  withRecut.setIdentity(identities().controller);
  const filters = [{ dimension: "path", keys: ["/docs"] }];
  const old = okOf(await actor.filtered_stats(SITE, DAY, DAY, filters));
  assert.deepEqual(okOf(await withRecut.filtered_stats(SITE, DAY, DAY, filters, [])), old);
  assert.deepEqual(okOf(await withRecut.filtered_stats(SITE, DAY, DAY, filters, [false])), old);
});
