import { after, before, test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PocketIc, PocketIcServer, SubnetStateType } from "@dfinity/pic";
import { headWasm, identities, installCanister, beacon, okOf } from "./setup.mjs";

const BEACONS = 100;

const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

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

  const send = (ip) =>
    beacon(actor, {
      site: "demo",
      origin: "https://demo.example",
      ip,
      userAgent: USER_AGENT,
      body: "n=pageview&p=%2F",
      headers: [["x-country-code", "DE"]],
    });

  assert.equal(await send("203.0.113.250"), 204); // warm-up
  const before = await pic.getCyclesBalance(canisterId);
  for (let i = 0; i < BEACONS; i++) {
    // A new visitor each time: the most expensive path.
    const ip = `${i < 50 ? "203.0.113" : "198.51.100"}.${i % 50}`;
    assert.equal(await send(ip), 204);
  }
  const after = await pic.getCyclesBalance(canisterId);

  const today = BigInt(Math.floor((await pic.getTime()) / 86_400_000));
  const stats = okOf(await actor.stats("demo", today, today));
  assert.ok(!stats.countries.some((r) => r.key === "(none)"), "every page view must have a country");
  assert.equal(
    stats.countries.reduce((n, r) => n + Number(r.views), 0),
    BEACONS + 1,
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
