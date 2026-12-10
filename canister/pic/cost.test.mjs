import { after, before, test } from "node:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PocketIc, PocketIcServer, SubnetStateType } from "@dfinity/pic";
import { headWasm, identities, installCanister, beacon, okOf } from "./setup.mjs";

const BEACONS = 100;
const CHUNK_BYTES = 1_048_576;
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

// Synthetic GEO1 table near the 16 MiB maximum (12 + 6*n4 + 10*n6 <= 16_777_216)
// that fits inside geo_commit's single-message instruction limit (~14.4 MB, 1.8M records).
// IPv4 starts span the 32-bit space evenly, so 203.0.113.x and 198.51.100.x match records.
function fullGeoTable() {
  const n4 = 900_000;
  const n6 = 900_000;
  const step4 = Math.floor(0x100000000 / n4);
  const buf = Buffer.allocUnsafe(12 + 6 * n4 + 10 * n6);
  buf.write("GEO1", 0, "ascii");
  buf.writeUInt32BE(n4, 4);
  buf.writeUInt32BE(n6, 8);
  const countries = [
    [0x55, 0x53], // US
    [0x44, 0x45], // DE
    [0x46, 0x52], // FR
    [0x4a, 0x50], // JP
  ];
  let off = 12;
  for (let i = 0; i < n4; i++) {
    buf.writeUInt32BE((i * step4) >>> 0, off);
    const c = countries[i & 3];
    buf[off + 4] = c[0];
    buf[off + 5] = c[1];
    off += 6;
  }
  for (let i = 0; i < n6; i++) {
    buf.writeBigUInt64BE(BigInt(i) << 40n, off);
    const c = countries[i & 3];
    buf[off + 8] = c[0];
    buf[off + 9] = c[1];
    off += 10;
  }
  const sha = Uint8Array.from(createHash("sha256").update(buf).digest());
  return { table: new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength), sha };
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
  okOf(await actor.add_site("demo", ["https://demo.example"]));

  const { table, sha } = fullGeoTable();
  okOf(await actor.geo_begin("2026-12"));
  for (let i = 0, off = 0; off < table.length; i++, off += CHUNK_BYTES) {
    okOf(await actor.geo_chunk(BigInt(i), table.subarray(off, off + CHUNK_BYTES)));
  }
  okOf(await actor.geo_commit(sha));
  const geo = await actor.geo_info();
  assert.equal(Number(geo.ipv4Records), 900_000);
  assert.equal(Number(geo.ipv6Records), 900_000);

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

  const day = BigInt(await pic.getTime()) / 86_400_000n;
  const s = okOf(await actor.stats("demo", day, day));
  assert.ok(
    s.countries.length > 0 && !s.countries.some((r) => r.key === "(none)"),
    "all measured IPs must match the table",
  );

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
