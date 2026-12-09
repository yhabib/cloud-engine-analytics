// event_props and the prop:<name> filter: event beacons with k.<name> properties, posted through
// http_request_update, read back by event_props and filtered_stats.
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

const SITE = "props-site";
const ORIGIN = "https://props.example";
const DESKTOP = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const START = Date.UTC(2026, 2, 10, 12, 0, 0);
const DAY = BigInt(Math.floor(START / 86_400_000));

let pic;
let actor;

const send = (ip, body) => beacon(actor, { site: SITE, origin: ORIGIN, ip, userAgent: DESKTOP, body });
const props = async (event, filters = [], from = DAY, to = DAY) =>
  okOf(await actor.event_props(SITE, from, to, event, filters));
const total = async (filters) => okOf(await actor.filtered_stats(SITE, DAY, DAY, filters)).total.views;
const values = (r, name) => r.props.find((p) => p.name === name)?.values.map((v) => [v.value, v.count, v.visitors]);

before(async () => {
  pic = await startPic();
  await pic.setTime(START);
  await pic.tick();
  ({ actor } = await installCanister(pic, await headWasm()));
  okOf(await actor.add_owner(identities().controller.getPrincipal()));
  okOf(await actor.add_site(SITE, [ORIGIN]));

  // v1: a page view, then two buy events (plan=pro, size=big and plan=pro). v2: a page view, then buy with plan=free.
  // A name that is not valid is dropped.
  assert.equal(await send("10.0.0.1", "n=pageview&p=%2F"), 204);
  assert.equal(await send("10.0.0.1", "n=buy&p=%2F&k.plan=pro&k.size=big"), 204);
  assert.equal(await send("10.0.0.1", "n=buy&p=%2F&k.plan=pro&k.bad-name=x"), 204);
  assert.equal(await send("10.0.0.2", "n=pageview&p=%2Fdocs"), 204);
  assert.equal(await send("10.0.0.2", "n=buy&p=%2Fdocs&k.plan=free"), 204);
});
after(async () => {
  await pic?.tearDown();
});

test("event_props counts rows and visitors by property value", async () => {
  const r = await props("buy");
  assert.deepEqual(r.firstDay, [DAY]);
  assert.equal(r.partial, false);
  assert.deepEqual(
    r.props.map((p) => p.name),
    ["plan", "size"],
  );
  assert.deepEqual(values(r, "plan"), [
    ["pro", 2n, 1n],
    ["free", 1n, 1n],
  ]);
  assert.deepEqual(values(r, "size"), [["big", 1n, 1n]]);
});

test("an event with an unknown name has no props", async () => {
  assert.deepEqual((await props("nothing")).props, []);
});

test("a filter keeps the sessions that match", async () => {
  assert.deepEqual(values(await props("buy", [{ dimension: "path", keys: ["/docs"] }]), "plan"), [["free", 1n, 1n]]);
  assert.deepEqual(values(await props("buy", [{ dimension: "prop:size", keys: ["big"] }]), "plan"), [["pro", 2n, 1n]]);
});

test("prop:<name> filters filtered_stats", async () => {
  assert.equal(await total([]), 2n);
  assert.equal(await total([{ dimension: "prop:plan", keys: ["free"] }]), 1n);
  assert.equal(await total([{ dimension: "prop:plan", keys: ["pro", "free"] }]), 2n);
  assert.equal(await total([{ dimension: "prop:plan", keys: ["none"] }]), 0n);
  assert.equal(
    await total([
      { dimension: "prop:plan", keys: ["free"] },
      { dimension: "prop:size", keys: ["big"] },
    ]),
    0n,
  );
});

test("errors", async () => {
  assert.equal(
    errOf(await actor.event_props(SITE, DAY, DAY, "buy", [{ dimension: "prop:bad-name", keys: ["x"] }])),
    "invalid filter",
  );
  assert.equal(errOf(await actor.event_props(SITE, DAY + 1n, DAY, "buy", [])), "invalid range");
  assert.equal(errOf(await actor.event_props("other-site", DAY, DAY, "buy", [])), "not authorized");
});
