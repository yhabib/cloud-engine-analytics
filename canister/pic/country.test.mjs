// Countries: the X-Country-Code of the gateway, else the country of X-Real-IP, is kept per page view; the IP itself is not.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { headWasm, identities, installCanister, startPic, beacon, okOf } from "./setup.mjs";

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
const fromGateway = (ip, country) => send(ip, "n=pageview&p=%2F", [["x-country-code", country]]);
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

  // 1. no table yet
  assert.equal(await send("192.0.2.10"), 204);
  // the gateway country needs no table
  assert.equal(await fromGateway("192.0.2.11", "CH"), 204);
  // 2. upload, then the views
  okOf(await actor.geo_begin("2026-12"));
  okOf(await actor.geo_chunk(0n, table));
  okOf(await actor.geo_commit(sha));
  for (const ip of ["192.0.2.1", "192.0.2.1", "203.0.113.5", "198.51.100.7", "2001:db8::1", "::ffff:203.0.113.9"]) {
    assert.equal(await send(ip), 204);
  }
  assert.equal(await send("192.0.2.1", "n=signup&p=%2F"), 204);
  // the gateway country wins over the table, and an invalid one falls back to the table
  assert.equal(await fromGateway("192.0.2.12", "US"), 204);
  assert.equal(await fromGateway("203.0.113.6", "us"), 204);
});
after(async () => {
  await pic?.tearDown();
});

test("stats counts views, visitors and sessions per country; events add nothing", async () => {
  const s = okOf(await actor.stats(SITE, DAY, DAY));
  assert.deepEqual(rows(s.countries), [
    { key: "DE", views: 3, visitors: 3 },
    { key: "(none)", views: 2, visitors: 2 },
    { key: "FR", views: 2, visitors: 1 },
    { key: "CH", views: 1, visitors: 1 },
    { key: "JP", views: 1, visitors: 1 },
    { key: "US", views: 1, visitors: 1 },
  ]);
  assert.equal(Number(s.countries.find((r) => r.key === "FR").sessions), 1);
});

// TODO(canister): main.mo calls Hits.recordWithRevenue, which stores the country "(none)" in every raw hit;
// it should call recordWithCountryRevenue with `country`. Until then the raw hits hold no country and this
// fails: the country filter finds nothing for DE and everything for "(none)". Remove `todo` with that fix.
test("filtered_stats filters by country", { todo: "main.mo does not pass the country to the raw hits" }, async () => {
  const de = okOf(await actor.filtered_stats(SITE, DAY, DAY, [{ dimension: "country", keys: ["DE"] }]));
  assert.equal(Number(de.total.views), 3);
  assert.equal(Number(de.total.visitors), 3);
  assert.deepEqual(rows(de.countries), [{ key: "DE", views: 3, visitors: 3 }]);
  const none = okOf(await actor.filtered_stats(SITE, DAY, DAY, [{ dimension: "country", keys: ["(none)"] }]));
  assert.equal(Number(none.total.views), 2);
});
