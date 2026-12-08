// conversions and the goal filter of filtered_stats: goals set by the owner, beacons from a few visitors.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { beacon, headWasm, identities, installCanister, startPic, errOf, okOf } from "./setup.mjs";

// See filtered-stats.test.mjs: one PocketIC server per process.
Object.defineProperty(process, "ppid", {
  value: process.pid,
  writable: true,
  enumerable: true,
  configurable: true,
});
assert.equal(process.ppid, process.pid, "could not override process.ppid for a per-process PocketIC server");

const SITE = "conv-site";
const ORIGIN = "https://conv.example";
const DESKTOP = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const MOBILE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const START = Date.UTC(2026, 2, 10, 12, 0, 0);
const DAY = BigInt(Math.floor(START / 86_400_000));

let pic;
let actor;

const send = (ip, body, userAgent = DESKTOP) => beacon(actor, { site: SITE, origin: ORIGIN, ip, userAgent, body });
const conv = async (filters = [], from = DAY, to = DAY) => okOf(await actor.conversions(SITE, from, to, filters));
const filtered = async (filters) => okOf(await actor.filtered_stats(SITE, DAY, DAY, filters));
const goal = (name, kind) => ({ name, kind, currency: [] });
const rows = (r) => r.goals.map((g) => [g.name, g.conversions, g.visitors]);

before(async () => {
  pic = await startPic();
  await pic.setTime(START);
  await pic.tick();
  ({ actor } = await installCanister(pic, await headWasm()));
  okOf(await actor.add_owner(identities().controller.getPrincipal()));
  okOf(await actor.add_site(SITE, [ORIGIN]));

  // v1 (desktop): / then /docs/intro, then signup. v2 (desktop): / then /docs/api. v3 (mobile): / then signup twice.
  assert.equal(await send("10.0.0.1", "n=pageview&p=%2F"), 204);
  assert.equal(await send("10.0.0.1", "n=pageview&p=%2Fdocs%2Fintro"), 204);
  assert.equal(await send("10.0.0.1", "n=signup&p=%2Fdocs%2Fintro"), 204);
  assert.equal(await send("10.0.0.2", "n=pageview&p=%2F"), 204);
  assert.equal(await send("10.0.0.2", "n=pageview&p=%2Fdocs%2Fapi"), 204);
  assert.equal(await send("10.0.0.3", "n=pageview&p=%2F", MOBILE), 204);
  assert.equal(await send("10.0.0.3", "n=signup&p=%2F", MOBILE), 204);
  assert.equal(await send("10.0.0.3", "n=signup&p=%2F", MOBILE), 204);
});
after(async () => {
  await pic?.tearDown();
});

test("a site without goals has no goal rows, and the range visitors", async () => {
  const r = await conv();
  assert.deepEqual(r.goals, []);
  assert.equal(r.visitors, 3n);
  assert.deepEqual(r.firstDay, [DAY]);
  assert.equal(r.partial, false);
});

test("with goals set: conversions and visitors of each goal, in the stored order", async () => {
  okOf(
    await actor.set_goals(SITE, [
      goal("Signup", { event: "signup" }),
      goal("Docs", { path: "/docs/*" }),
      goal("Home", { path: "/" }),
      goal("Never", { event: "nothing" }),
    ]),
  );
  const r = await conv();
  assert.deepEqual(rows(r), [
    ["Signup", 3n, 2n],
    ["Docs", 2n, 2n],
    ["Home", 3n, 3n],
    ["Never", 0n, 0n],
  ]);
  assert.equal(r.visitors, 3n);
  assert.equal(r.visitors, (await filtered([])).total.visitors);
});

test("with a filter: only the sessions that match", async () => {
  const r = await conv([{ dimension: "device", keys: ["mobile"] }]);
  assert.deepEqual(rows(r), [
    ["Signup", 2n, 1n],
    ["Docs", 0n, 0n],
    ["Home", 1n, 1n],
    ["Never", 0n, 0n],
  ]);
  assert.equal(r.visitors, (await filtered([{ dimension: "device", keys: ["mobile"] }])).total.visitors);
});

test("the goal filter of filtered_stats", async () => {
  // sessions that signed up: v1 (2 page views) and v3 (1)
  const f = await filtered([{ dimension: "goal", keys: ["Signup"] }]);
  assert.deepEqual(f.total, { views: 3n, sessions: 2n, visitors: 2n, bounces: 1n });
  // a goal name that does not exist matches nothing
  assert.equal((await filtered([{ dimension: "goal", keys: ["Unknown"] }])).total.views, 0n);
  // two goals, and a second filter
  assert.equal((await filtered([{ dimension: "goal", keys: ["Docs", "Signup"] }])).total.views, 5n);
  const both = await filtered([
    { dimension: "goal", keys: ["Signup"] },
    { dimension: "device", keys: ["mobile"] },
  ]);
  assert.equal(both.total.views, 1n);
  // the goal dimension also filters conversions
  const r = await conv([{ dimension: "goal", keys: ["Docs"] }]);
  assert.deepEqual(rows(r)[0], ["Signup", 1n, 1n]);
});

test("invalid filters", async () => {
  assert.ok(
    errOf(await actor.conversions(SITE, DAY, DAY, [{ dimension: "nope", keys: ["x"] }])).includes("invalid filter"),
  );
  assert.ok(
    errOf(await actor.conversions(SITE, DAY, DAY, [{ dimension: "goal", keys: [] }])).includes("invalid filter"),
  );
  assert.ok(errOf(await actor.conversions(SITE, DAY + 1n, DAY, [])).includes("invalid range"));
});
