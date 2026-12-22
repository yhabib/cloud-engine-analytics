import { after, before, test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PocketIc, PocketIcServer, SubnetStateType } from "@dfinity/pic";
import { headWasm, identities, installCanister, beacon, okOf, errOf } from "./setup.mjs";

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

// tracker.auto.js sends one engagement beacon for a page view, so it must cost less than the page view.
test("an engagement beacon costs about the number of million cycles in the README", async () => {
  const { controller, owner } = identities();
  const { actor, canisterId } = await installCanister(pic, await headWasm());
  actor.setIdentity(controller);
  okOf(await actor.add_owner(owner.getPrincipal()));
  actor.setIdentity(owner);
  okOf(await actor.add_site("demo", ["https://demo.example"]));
  const cost = async (body) => {
    const send = async (ip) =>
      assert.equal(
        await beacon(actor, { site: "demo", origin: "https://demo.example", ip, userAgent: USER_AGENT, body }),
        204,
      );
    await send("203.0.113.250"); // warm-up
    const before = await pic.getCyclesBalance(canisterId);
    for (let i = 0; i < 20; i++) await send(`203.0.113.${i}`);
    return Number(before - (await pic.getCyclesBalance(canisterId))) / 20;
  };
  const view = await cost("n=&p=%2F");
  const engagement = await cost("n=engagement&p=%2F&e=12&d=40&i=1");
  const today = BigInt(Math.floor((await pic.getTime()) / 86_400_000));
  assert.equal(Number(okOf(await actor.stats("demo", today, today)).engagement[0].count), 21);

  const millions = engagement / 1e6;
  console.log(`Measured cost of one engagement beacon: ${millions.toFixed(2)} million cycles, page view ${view / 1e6}`);
  assert.ok(
    engagement > 0 && engagement < view,
    `an engagement beacon costs ${engagement} cycles, a page view ${view}`,
  );
  const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");
  const matches = [...readme.matchAll(/An engagement beacon costs about (\d+(?:\.\d)?) million cycles\./g)];
  assert.equal(matches.length, 1, "README.md must state the cost exactly once");
  assert.ok(Math.abs(Number(matches[0][1]) - millions) <= 0.3 * millions, `measured ${millions.toFixed(2)} million`);
});

// Each caller can send claim_owner and accept_invite, so a wrong call must stay cheap: less than a quarter of one page view.
test("a wrong setup code and a wrong invite secret cost less than a quarter of one page view", async () => {
  const { controller, owner, stranger } = identities();
  const { actor, canisterId } = await installCanister(pic, await headWasm());
  for (let i = 0; i < 4; i++) await pic.tick();
  actor.setIdentity(stranger);
  const measure = async (call, text) => {
    assert.equal(errOf(await call()), text); // warm-up
    const before = await pic.getCyclesBalance(canisterId);
    for (let i = 0; i < 20; i++) assert.equal(errOf(await call()), text);
    return Number(before - (await pic.getCyclesBalance(canisterId))) / 20;
  };
  const claim = await measure(() => actor.claim_owner("0000-0000-0000-0000-0000-0000-0000-0000"), "invalid setup code");

  actor.setIdentity(controller);
  okOf(await actor.add_owner(owner.getPrincipal()));
  actor.setIdentity(owner);
  okOf(await actor.add_site("demo", ["https://demo.example"]));
  // the most work for a wrong secret: the full list of open invites
  for (let i = 0; i < 20; i++) okOf(await actor.create_invite({ viewer: "demo" }));
  actor.setIdentity(stranger);
  const accept = await measure(() => actor.accept_invite("0".repeat(32)), "invalid invite");

  actor.setIdentity(owner);
  const send = (ip) =>
    beacon(actor, {
      site: "demo",
      origin: "https://demo.example",
      ip,
      userAgent: USER_AGENT,
      body: "n=pageview&p=%2F",
    });
  assert.equal(await send("203.0.113.250"), 204);
  const before = await pic.getCyclesBalance(canisterId);
  for (let i = 0; i < 20; i++) assert.equal(await send(`203.0.113.${i}`), 204);
  const view = Number(before - (await pic.getCyclesBalance(canisterId))) / 20;

  console.log(`Measured cost: wrong claim_owner ${claim}, wrong accept_invite ${accept}, page view ${view} cycles`);
  assert.ok(claim > 0 && accept > 0, "the subnet must charge cycles");
  assert.ok(claim < view / 4, `a wrong claim_owner costs ${claim} cycles, a page view ${view}`);
  assert.ok(accept < view / 4, `a wrong accept_invite costs ${accept} cycles, a page view ${view}`);
});
