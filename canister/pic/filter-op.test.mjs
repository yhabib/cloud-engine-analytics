// Filter.op: a caller without op, with op null and with op is get the same result; isNot, contains and entryPage are checked below.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { beacon, headWasm, idlFactoryWithOp, identities, installCanister, startPic, okOf } from "./setup.mjs";

// @dfinity/pic names the PocketIC port file after process.ppid, and every test file is a child of
// the same `node --test` process, so all files would share one server and the first tearDown would
// kill it for the others. Give this process its own port file. Remove once startPic() starts one
// server per process.
Object.defineProperty(process, "ppid", {
  value: process.pid,
  writable: true,
  enumerable: true,
  configurable: true,
});
assert.equal(process.ppid, process.pid, "could not override process.ppid for a per-process PocketIC server");

const SITE = "filter-op-site";
const ORIGIN = "https://filterop.example";
const START = Date.UTC(2026, 2, 10, 12, 0, 0);
const DAY = BigInt(Math.floor(START / 86_400_000));
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

let pic;
let actor; // old client: Filter without op
let withOp; // current client: Filter with op : opt FilterOp

const send = (ip, body) => beacon(actor, { site: SITE, origin: ORIGIN, ip, userAgent: UA, body });

before(async () => {
  pic = await startPic();
  await pic.setTime(START);
  await pic.tick();
  let canisterId;
  ({ actor, canisterId } = await installCanister(pic, await headWasm()));
  okOf(await actor.add_owner(identities().controller.getPrincipal()));
  okOf(await actor.add_site(SITE, [ORIGIN]));
  withOp = pic.createActor({ idlFactory: idlFactoryWithOp, canisterId });
  withOp.setIdentity(identities().controller);
  assert.equal(await send("10.0.1.1", "n=pageview&p=%2F"), 204);
  assert.equal(await send("10.0.1.1", "n=pageview&p=%2Fdocs"), 204);
  assert.equal(await send("10.0.1.2", "n=pageview&p=%2Fdocs"), 204);
});
after(async () => {
  await pic?.tearDown();
});

const filtersOf = (op) => [{ dimension: "path", keys: ["/docs"], ...(op ? { op } : {}) }];
const query = (filters, a = withOp) => a.filtered_stats(SITE, DAY, DAY, filters);

test("a caller without op, with op null and with op is get the same result", async () => {
  const old = okOf(await actor.filtered_stats(SITE, DAY, DAY, [{ dimension: "path", keys: ["/docs"] }]));
  assert.equal(old.total.views, 2n);
  assert.deepEqual(okOf(await query(filtersOf([]))), old);
  assert.deepEqual(okOf(await query(filtersOf([{ is: null }]))), old);
});

const views = async (filters) => okOf(await query(filters)).total.views;

test("path isNot", async () => {
  assert.equal(await views(filtersOf([{ isNot: null }])), 1n);
});

test("path contains is case-insensitive", async () => {
  assert.equal(await views([{ dimension: "path", keys: ["DOC"], op: [{ contains: null }] }]), 2n);
  assert.equal(await views([{ dimension: "path", keys: ["nothing"], op: [{ contains: null }] }]), 0n);
});

test("entryPage is: the sessions that started on the page", async () => {
  assert.equal(await views([{ dimension: "entryPage", keys: ["/"], op: [{ is: null }] }]), 2n);
  assert.equal(await views([{ dimension: "entryPage", keys: ["/docs"], op: [] }]), 1n);
  assert.equal(await views([{ dimension: "entryPage", keys: ["/"], op: [{ isNot: null }] }]), 1n);
});

test("conversions counts the visitors of an isNot filter", async () => {
  const r = okOf(await withOp.conversions(SITE, DAY, DAY, filtersOf([{ isNot: null }])));
  assert.equal(r.visitors, 1n);
});

test("an invalid contains key is rejected", async () => {
  const r = await query([{ dimension: "path", keys: [""], op: [{ contains: null }] }]);
  assert.deepEqual(r, { err: "invalid filter" });
});
