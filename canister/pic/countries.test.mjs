// The country of a page view, found from x-real-ip with the uploaded IP-to-country table:
// `stats.countries`, `filtered_stats.countries` and the `country` filter. The IP is never stored.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beacon, headWasm, identities, installCanister, startPic, okOf } from "./setup.mjs";

// One PocketIC server per process, see inspect.test.mjs.
Object.defineProperty(process, "ppid", {
  value: process.pid,
  writable: true,
  enumerable: true,
  configurable: true,
});
assert.equal(process.ppid, process.pid, "could not override process.ppid for a per-process PocketIC server");

const SITE = "countries-site";
const ORIGIN = "https://countries.example";
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const BODY = "n=pageview&p=%2F";

const fixture = readFileSync(join(import.meta.dirname, "..", "test", "fixtures", "geo.mo"), "utf8");
const field = (name) => fixture.match(new RegExp(`public let ${name} : Text = "([^"]*)";`))[1];
const table = Uint8Array.from(Buffer.from(field("table"), "hex"));
const sha = Uint8Array.from(Buffer.from(field("sha256"), "hex"));

const FR1 = "192.0.2.10";
const FR2 = "192.0.2.200";
const DE = "203.0.113.5";
const NONE = "198.51.100.9";
const JP = "2001:db8::77";
const IPS = [FR1, FR2, DE, NONE, JP];

const ids = identities();
let pic;
let actor;
let day;

before(async () => {
  pic = await startPic();
  ({ actor } = await installCanister(pic, await headWasm()));
  day = BigInt(await pic.getTime()) / 86_400_000n;
  actor.setIdentity(ids.controller);
  okOf(await actor.add_owner(ids.owner.getPrincipal()));
  actor.setIdentity(ids.owner);
  okOf(await actor.add_site(SITE, [ORIGIN]));
  okOf(await actor.geo_begin("2026-12"));
  okOf(await actor.geo_chunk(0n, table));
  okOf(await actor.geo_commit(sha));
  actor.setIdentity(ids.anonymous);
  for (const ip of [FR1, FR1, FR2, DE, NONE, JP]) {
    assert.equal(await beacon(actor, { site: SITE, origin: ORIGIN, ip, userAgent: UA, body: BODY }), 204);
  }
  actor.setIdentity(ids.owner);
});
after(async () => {
  await pic?.tearDown();
});

const plain = (rows) => rows.map((r) => ({ key: r.key, views: Number(r.views), visitors: Number(r.visitors) }));
const EXPECTED = [
  { key: "FR", views: 3, visitors: 2 },
  { key: "(none)", views: 1, visitors: 1 },
  { key: "DE", views: 1, visitors: 1 },
  { key: "JP", views: 1, visitors: 1 },
];
const keysOf = (value) => {
  const keys = [];
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      if (typeof v.key === "string") keys.push(v.key);
      Object.values(v).forEach(walk);
    }
  };
  walk(value);
  return keys;
};

test("stats has the countries, sorted by views then key", async () => {
  const s = okOf(await actor.stats(SITE, day, day));
  assert.deepEqual(plain(s.countries), EXPECTED);
});

test("filtered_stats without filters has the same countries", async () => {
  const s = okOf(await actor.filtered_stats(SITE, day, day, []));
  assert.deepEqual(plain(s.countries), EXPECTED);
});

test("the country filter keeps only the visitors of that country", async () => {
  const s = okOf(await actor.filtered_stats(SITE, day, day, [{ dimension: "country", keys: ["FR"] }]));
  assert.equal(Number(s.total.views), 3);
  assert.equal(Number(s.total.visitors), 2);
  assert.deepEqual(plain(s.countries), [{ key: "FR", views: 3, visitors: 2 }]);
  for (const list of [s.paths, s.browsers, s.devices, s.oses, s.languages]) {
    assert.equal(
      list.reduce((n, r) => n + Number(r.views), 0),
      3,
    );
  }
});

test('the key "(none)" matches the visitors without a country', async () => {
  const s = okOf(await actor.filtered_stats(SITE, day, day, [{ dimension: "country", keys: ["(none)"] }]));
  assert.equal(Number(s.total.views), 1);
  assert.deepEqual(plain(s.countries), [{ key: "(none)", views: 1, visitors: 1 }]);
});

test("no list of stats or filtered_stats has an IP as a key", async () => {
  const all = [
    okOf(await actor.stats(SITE, day, day)),
    okOf(await actor.filtered_stats(SITE, day, day, [])),
    okOf(await actor.filtered_stats(SITE, day, day, [{ dimension: "country", keys: ["FR"] }])),
  ];
  for (const s of all) {
    for (const key of keysOf(s)) assert.ok(!IPS.includes(key), `an IP is a key: ${key}`);
    const text = JSON.stringify(s, (_, v) => (typeof v === "bigint" ? String(v) : v));
    for (const ip of IPS) assert.ok(!text.includes(ip), `${ip} is in the result`);
  }
});
