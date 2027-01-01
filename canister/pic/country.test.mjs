// Countries: the X-Country-Code of the gateway is kept per page view; the IP is not.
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

const SITE = "demo";
const ORIGIN = "https://demo.example";
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const START = Date.UTC(2026, 2, 10, 12, 0, 0);
const DAY = BigInt(Math.floor(START / 86_400_000));

const ids = identities();
let pic;
let actor;
const send = (ip, body = "n=pageview&p=%2F", headers = []) =>
  beacon(actor, { site: SITE, origin: ORIGIN, ip, userAgent: USER_AGENT, body, headers });
const fromGateway = (ip, country, body = "n=pageview&p=%2F") => send(ip, body, [["x-country-code", country]]);
const rows = (list) => list.map((r) => ({ key: r.key, views: Number(r.views), visitors: Number(r.visitors) }));

before(async () => {
  pic = await startPic();
  await pic.setTime(START);
  await pic.tick();
  ({ actor } = await installCanister(pic, await headWasm()));
  actor.setIdentity(ids.controller);
  okOf(await actor.add_owner(ids.owner.getPrincipal()));
  actor.setIdentity(ids.owner);
  okOf(await actor.add_site(SITE, [ORIGIN]));

  for (const [ip, country] of [
    ["192.0.2.1", "FR"],
    ["192.0.2.1", "FR"],
    ["203.0.113.5", "DE"],
    ["203.0.113.6", "DE"],
    ["2001:db8::1", "JP"],
  ]) {
    assert.equal(await fromGateway(ip, country), 204);
  }
  // No header, an invalid one and "ZZ" are "(none)"
  assert.equal(await send("198.51.100.7"), 204);
  assert.equal(await fromGateway("198.51.100.8", "de"), 204);
  assert.equal(await fromGateway("198.51.100.9", "ZZ"), 204);
  // A custom event adds no country row
  assert.equal(await fromGateway("192.0.2.1", "FR", "n=signup&p=%2F"), 204);
});
after(async () => {
  await pic?.tearDown();
});

test("stats counts views, visitors and sessions per country; events add nothing", async () => {
  const s = okOf(await actor.stats(SITE, DAY, DAY));
  assert.deepEqual(rows(s.countries), [
    { key: "(none)", views: 3, visitors: 3 },
    { key: "DE", views: 2, visitors: 2 },
    { key: "FR", views: 2, visitors: 1 },
    { key: "JP", views: 1, visitors: 1 },
  ]);
  assert.equal(Number(s.countries.find((r) => r.key === "FR").sessions), 1);
});

test("filtered_stats filters by country", async () => {
  const de = okOf(await actor.filtered_stats(SITE, DAY, DAY, [{ dimension: "country", keys: ["DE"] }]));
  assert.equal(Number(de.total.views), 2);
  assert.equal(Number(de.total.visitors), 2);
  assert.deepEqual(rows(de.countries), [{ key: "DE", views: 2, visitors: 2 }]);
  const none = okOf(await actor.filtered_stats(SITE, DAY, DAY, [{ dimension: "country", keys: ["(none)"] }]));
  assert.equal(Number(none.total.views), 3);
});

test("filtered_stats and stats agree on the countries of the same page views", async () => {
  const s = okOf(await actor.stats(SITE, DAY, DAY));
  assert.equal(s.countries.length, 4);
  const all = okOf(await actor.filtered_stats(SITE, DAY, DAY, []));
  assert.deepEqual(all.countries, s.countries);
  for (const row of s.countries) {
    const one = okOf(await actor.filtered_stats(SITE, DAY, DAY, [{ dimension: "country", keys: [row.key] }]));
    assert.deepEqual(one.countries, [row]);
    assert.equal(one.total.visitors, row.visitors);
    assert.equal(one.total.sessions, row.sessions);
  }
});
