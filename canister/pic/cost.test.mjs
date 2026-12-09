import { after, before, test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { PocketIc, PocketIcServer, SubnetStateType } from "@dfinity/pic";
import { headWasm, identities, installCanister, beacon, okOf } from "./setup.mjs";

const BEACONS = 100;
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

const MIB = 1_048_576;

// A synthetic GEO1 table close to the 16 MiB maximum (format: canister/src/Geo.mo). IPv4 records start
// every 2800 addresses from 0.0.0.0 (so 203.0.113.x and 198.51.100.x fall in records), IPv6 records
// in steps of 2^20 in the low half of the first 64 bits, each with a country from A..Z.
function syntheticTable() {
  const n4 = 1_500_000;
  const n6 = 770_000;
  const size = 12 + 6 * n4 + 10 * n6;
  assert.ok(size <= 16_777_216 && size > 16_000_000);
  const buf = Buffer.alloc(size);
  buf.write("GEO1", 0, "ascii");
  buf.writeUInt32BE(n4, 4);
  buf.writeUInt32BE(n6, 8);
  const letter = (i) => 65 + (i % 26);
  for (let i = 0; i < n4; i++) {
    const at = 12 + 6 * i;
    buf.writeUInt32BE(i * 2800, at);
    buf[at + 4] = letter(i);
    buf[at + 5] = letter(Math.floor(i / 26) + 7);
  }
  for (let i = 0; i < n6; i++) {
    const at = 12 + 6 * n4 + 10 * i;
    buf.writeUInt32BE(0x20000000 + (i >>> 12), at);
    buf.writeUInt32BE(((i & 0xfff) << 20) >>> 0, at + 4);
    buf[at + 8] = letter(i);
    buf[at + 9] = letter(Math.floor(i / 26) + 3);
  }
  return buf;
}

let server;
let pic;
before(async () => {
  server = await PocketIcServer.start();
  // An application subnet charges cycles for every call.
  pic = await PocketIc.create(server.getUrl(), { application: [{ state: { type: SubnetStateType.New } }] });
});
after(async () => {
  try {
    await pic?.tearDown();
  } finally {
    await server?.stop();
  }
});

test("one page view costs about the number of million cycles in the README", async () => {
  const { controller, owner } = identities();
  const { actor, canisterId } = await installCanister(pic, await headWasm());
  actor.setIdentity(controller);
  okOf(await actor.add_owner(owner.getPrincipal()));
  actor.setIdentity(owner);
  const table = syntheticTable();
  okOf(await actor.geo_begin("2026-12"));
  for (let i = 0, at = 0; at < table.length; i++, at += MIB) {
    okOf(await actor.geo_chunk(BigInt(i), table.subarray(at, Math.min(at + MIB, table.length))));
  }
  okOf(await actor.geo_commit(createHash("sha256").update(table).digest()));
  const geo = await actor.geo_info();
  assert.equal(Number(geo.ipv4Records), 1_500_000);
  okOf(await actor.add_site("demo", ["https://demo.example"]));

  const send = (ip) =>
    beacon(actor, {
      site: "demo",
      origin: "https://demo.example",
      ip,
      userAgent: USER_AGENT,
      body: "n=pageview&p=%2F",
    });

  assert.equal(await send("203.0.113.250"), 204); // warm-up
  const before = await pic.getCyclesBalance(canisterId);
  for (let i = 0; i < BEACONS; i++) {
    // A new visitor each time: the most expensive path.
    const ip = `${i < 50 ? "203.0.113" : "198.51.100"}.${i % 50}`;
    assert.equal(await send(ip), 204);
  }
  const after = await pic.getCyclesBalance(canisterId);

  const perBeacon = Number(before - after) / BEACONS;
  assert.ok(perBeacon > 0, "the subnet must charge cycles");
  const millions = perBeacon / 1e6;
  console.log(`Measured cost of one page view: ${perBeacon} cycles (${millions.toFixed(2)} million)`);

  const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
  const re = /A page view costs about (\d+(?:\.\d)?) million cycles\./g;
  const matches = [...readme.matchAll(re)];
  assert.equal(matches.length, 1, "README.md must state the cost exactly once");
  const costSection = readme.split(/^## /m).find((s) => s.startsWith("Cost\n"));
  assert.ok(costSection && /A page view costs about/.test(costSection), "the sentence must be in the ## Cost section");
  const stated = Number(matches[0][1]);
  assert.ok(
    Math.abs(stated - millions) <= 0.3 * millions,
    `README says ${stated} million cycles, measured ${millions.toFixed(2)} million`,
  );
});
