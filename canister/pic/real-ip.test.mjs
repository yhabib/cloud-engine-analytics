// The x-real-ip header of the beacon endpoint: `system func inspect` rejects a direct call with a
// missing or empty header, any other value goes on.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beacon, headWasm, identities, installCanister, startPic, okOf } from "./setup.mjs";

// One PocketIC server per process, see filtered-stats.test.mjs.
Object.defineProperty(process, "ppid", {
  value: process.pid,
  writable: true,
  enumerable: true,
  configurable: true,
});
assert.equal(process.ppid, process.pid, "could not override process.ppid for a per-process PocketIC server");

const fixture = readFileSync(join(import.meta.dirname, "..", "test", "fixtures", "geo.mo"), "utf8");
const field = (name) => fixture.match(new RegExp(`public let ${name} : Text = "([^"]*)";`))[1];
const TABLE = Uint8Array.from(Buffer.from(field("table"), "hex"));
const SHA = Uint8Array.from(Buffer.from(field("sha256"), "hex"));
const START = Date.UTC(2026, 2, 10, 12, 0, 0);
const DAY = BigInt(Math.floor(START / 86_400_000));

const SITE = "real-ip-site";
const ORIGIN = "https://real-ip.example";
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const BODY = "n=pageview&p=%2F";

let pic;
let actor;

before(async () => {
  pic = await startPic();
  await pic.setTime(START);
  await pic.tick();
  let canisterIdG;
  ({ actor, canisterId: canisterIdG } = await installCanister(pic, await headWasm()));
  okOf(await actor.add_owner(identities().controller.getPrincipal()));
  okOf(await actor.add_site(SITE, [ORIGIN]));
  okOf(await actor.add_site(COUNTRY_SITE, [ORIGIN]));
});
after(async () => {
  await pic?.tearDown();
});

const COUNTRY_SITE = "country-site";
const send = (ip, site = SITE) => beacon(actor, { site, origin: ORIGIN, ip, userAgent: USER_AGENT, body: BODY });

test("a beacon with an x-real-ip header is accepted", async () => {
  assert.equal(await send("1.2.3.4"), 204);
});

test("a beacon with an empty x-real-ip header is rejected", async () => {
  await assert.rejects(send(""));
});

test("a beacon without an x-real-ip header is rejected", async () => {
  await assert.rejects(
    actor.http_request_update({
      method: "POST",
      url: `/e?site=${SITE}`,
      headers: [
        ["origin", ORIGIN],
        ["user-agent", USER_AGENT],
        ["content-type", "text/plain"],
      ],
      body: new TextEncoder().encode(BODY),
      certificate_version: [],
    }),
  );
});

const IPS = ["192.0.2.10", "192.0.2.77", "203.0.113.5", "198.51.100.9", "2001:db8::1"];
const row = (key, views, visitors) => ({
  key,
  views: BigInt(views),
  visitors: BigInt(visitors),
  sessions: BigInt(visitors),
});
const EXPECTED = [row("FR", 2, 2), row("(none)", 1, 1), row("DE", 1, 1), row("JP", 1, 1)];
// views descending, then key ascending
EXPECTED.sort((a, b) => Number(b.views - a.views) || (a.key < b.key ? -1 : 1));

// Every text of a result: no key of any list is a sent IP.
const keysOf = (value, out = []) => {
  if (Array.isArray(value)) value.forEach((v) => keysOf(v, out));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (k === "key" && typeof v === "string") out.push(v);
      else keysOf(v, out);
    }
  }
  return out;
};

test("countries of page views come from the x-real-ip header and the uploaded table", async () => {
  okOf(await actor.geo_begin("2026-12"));
  okOf(await actor.geo_chunk(0n, TABLE));
  okOf(await actor.geo_commit(SHA));

  for (const ip of IPS) assert.equal(await send(ip, COUNTRY_SITE), 204);

  const stats = okOf(await actor.stats(COUNTRY_SITE, DAY, DAY));
  assert.deepEqual(stats.countries, EXPECTED);

  for (const ip of IPS) assert.ok(!keysOf(stats).includes(ip), `stats holds the IP ${ip}`);
});

test("filtered_stats lists the countries and filters by country", async () => {
  const stats = okOf(await actor.stats(COUNTRY_SITE, DAY, DAY));
  const filtered = okOf(await actor.filtered_stats(COUNTRY_SITE, DAY, DAY, []));
  assert.deepEqual(filtered.countries, EXPECTED);

  const fr = okOf(await actor.filtered_stats(COUNTRY_SITE, DAY, DAY, [{ dimension: "country", keys: ["FR"] }]));
  assert.equal(fr.total.views, 2n);
  assert.equal(fr.total.visitors, 2n);
  assert.deepEqual(fr.countries, [row("FR", 2, 2)]);
  for (const [name, value] of Object.entries(fr)) {
    // every list of rows holds only the 2 FR views
    if (Array.isArray(value) && value.length && typeof value[0] === "object" && "views" in value[0]) {
      assert.ok(
        value.every((r) => r.views <= 2n),
        name,
      );
    }
  }

  for (const result of [stats, filtered, fr]) {
    const keys = keysOf(result);
    for (const ip of IPS) assert.ok(!keys.includes(ip), `a list holds the IP ${ip}`);
  }
});

test("an error text does not hold the IP", async () => {
  const err = await actor.filtered_stats(COUNTRY_SITE, DAY, DAY, [{ dimension: "nope", keys: ["192.0.2.10"] }]);
  if ("err" in err) for (const ip of IPS) assert.ok(!err.err.includes(ip));
});
