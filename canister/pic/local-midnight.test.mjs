// Days, salts and session state are cut at the local midnight of each site, not at 00:00 UTC.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { headWasm, identities, installCanister, startPic, okOf, beacon } from "./setup.mjs";

// @dfinity/pic names the PocketIC port file after process.ppid, which every test file shares; give
// this process its own (see time-zone.test.mjs).
Object.defineProperty(process, "ppid", { value: process.pid, writable: true, enumerable: true, configurable: true });

const ORIGIN = (s) => `https://${s}.example`;
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const PLUS13 = [{ from: 0n, minutes: 780n }];
const MINUS8 = [{ from: 0n, minutes: -480n }];
const DAY_MS = 86_400_000;
const START = Date.UTC(2026, 2, 10, 12, 0, 0);
const U = Math.floor(START / DAY_MS); // the UTC day of START
// Local day of an instant in a fixed offset.
const dayAt = (ms, minutes) => Math.floor((ms + minutes * 60_000) / DAY_MS);
const at = (d, h, m = 0) => Date.UTC(2026, 2, d, h, m, 0);

let pic;
let actor;
let canisterId;
let since;

before(async () => {
  const wasm = await headWasm();
  pic = await startPic();
  await pic.setTime(START);
  await pic.tick();
  ({ actor, canisterId } = await installCanister(pic, wasm));
  const { controller, owner } = identities();
  actor.setIdentity(controller);
  okOf(await actor.add_owner(owner.getPrincipal()));
  actor.setIdentity(owner);
  for (const s of ["plus", "minus", "hold"]) okOf(await actor.add_site(s, [ORIGIN(s)]));
  // The same record as the canister returns, with `since`; setup.mjs decodes without it.
  since = pic.createActor({
    idlFactory: ({ IDL }) => {
      const ZoneOffset = IDL.Record({ from: IDL.Int, minutes: IDL.Int });
      const SiteTimeZone = IDL.Record({
        zone: IDL.Text,
        offsets: IDL.Vec(ZoneOffset),
        setAt: IDL.Opt(IDL.Int),
        since: IDL.Opt(IDL.Nat),
      });
      return IDL.Service({
        site_time_zone: IDL.Func([IDL.Text], [IDL.Variant({ ok: SiteTimeZone, err: IDL.Text })], ["query"]),
      });
    },
    canisterId,
  });
  since.setIdentity(owner);
});

after(async () => {
  await pic?.tearDown();
});

const send = async (site, ip, ms, path = "/") => {
  // Time only moves forward; a beacon at an instant that has passed is sent now.
  const { nanosSinceEpoch } = await pic.client.getTime();
  if (BigInt(ms) * 1_000_000n > nanosSinceEpoch) {
    await pic.setTime(ms);
    await pic.tick();
  }
  assert.equal(await beacon(actor, { site, origin: ORIGIN(site), ip, userAgent: UA, body: `p=${path}` }), 204);
};
const days = async (site, from, to) => okOf(await actor.stats(site, BigInt(from), BigInt(to))).days;
const row = (rows, day) => rows.find((r) => r.day === BigInt(day));
const sinceOf = async (site) => okOf(await since.site_time_zone(site)).since;

test("setting a zone returns since, and a zone change back holds the day", async () => {
  assert.deepEqual(await sinceOf("hold"), []);
  const hours13 = dayAt(START, 780);
  assert.equal(hours13, U + 1);
  okOf(await actor.set_site_time_zone("hold", "Pacific/Auckland", PLUS13));
  assert.deepEqual(await sinceOf("hold"), [BigInt(U + 1)]);
  await send("hold", "10.9.0.1", START + 1000);
  assert.equal(row(await days("hold", U, U + 2), U + 1).views, 1n);

  // UTC-8 is a day behind: the site keeps its day U + 1 and the cut starts after it.
  okOf(await actor.set_site_time_zone("hold", "America/Los_Angeles", MINUS8));
  assert.deepEqual(await sinceOf("hold"), [BigInt(U + 2)]);
  await send("hold", "10.9.0.1", START + 2000);
  const rows = await days("hold", U, U + 2);
  assert.equal(row(rows, U + 1).views, 2n);
  assert.equal(row(rows, U), undefined);
  // The zone change dropped the salt: the same visitor counts again.
  assert.equal(row(rows, U + 1).visitors, 2n);

  // Back to UTC+13: the day still does not go back, and later days are not cut again.
  okOf(await actor.set_site_time_zone("hold", "Pacific/Auckland", PLUS13));
  assert.ok(Number((await sinceOf("hold"))[0]) >= U + 1);
});

test("page views around each local midnight go to the right day and the visitor counts again", async () => {
  okOf(await actor.set_site_time_zone("plus", "Pacific/Auckland", PLUS13));
  okOf(await actor.set_site_time_zone("minus", "America/Los_Angeles", MINUS8));
  const dPlus = dayAt(START, 780); // U + 1
  const dMinus = dayAt(START, -480); // U
  assert.deepEqual([dPlus, dMinus], [U + 1, U]);
  assert.deepEqual(await sinceOf("plus"), [BigInt(dPlus)]);
  assert.deepEqual(await sinceOf("minus"), [BigInt(dMinus + 1)]);

  // 08:00Z on March 11 is the local midnight of UTC-8; 11:00Z is the one of UTC+13.
  await send("minus", "10.1.0.1", at(11, 7, 59));
  await send("plus", "10.1.0.1", at(11, 7, 59));
  await send("minus", "10.1.0.1", at(11, 8, 1));
  await send("plus", "10.1.0.1", at(11, 8, 1));
  let m = await days("minus", dMinus, dMinus + 1);
  assert.equal(row(m, dMinus).views, 1n);
  assert.equal(row(m, dMinus + 1).views, 1n);
  assert.equal(row(m, dMinus + 1).visitors, 1n);
  // UTC+13 has not reached its midnight: both views are on its day, one visitor.
  let p = await days("plus", dPlus, dPlus + 1);
  assert.equal(row(p, dPlus).views, 2n);
  assert.equal(row(p, dPlus).visitors, 1n);
  assert.equal(row(p, dPlus + 1), undefined);

  await send("plus", "10.1.0.1", at(11, 10, 59));
  await send("plus", "10.1.0.1", at(11, 11, 1));
  p = await days("plus", dPlus, dPlus + 1);
  assert.equal(row(p, dPlus).views, 3n);
  assert.equal(row(p, dPlus).visitors, 1n);
  assert.equal(row(p, dPlus + 1).views, 1n);
  // The same visitor is new after the local midnight of its site.
  assert.equal(row(p, dPlus + 1).visitors, 1n);
  assert.equal(row(p, dPlus + 1).sessions, 1n);
  // The reset of one site left the other alone.
  m = await days("minus", dMinus, dMinus + 1);
  assert.equal(row(m, dMinus + 1).views, 1n);
  assert.deepEqual(await sinceOf("plus"), [BigInt(dPlus)]);
});

test("the timer resets a site at its next local midnight while no beacon arrives", async () => {
  // Midnight of UTC-8 on March 12 is 08:00Z. Advance past it with no beacon: the timer runs.
  await pic.setTime(at(12, 7, 59));
  await pic.tick();
  await pic.advanceTime(2 * 60_000);
  await pic.tick();
  await pic.tick();
  // The first beacon of the new day is counted on the new day as a new visitor. (A reset by the
  // timer and one by this beacon give the same counts, so the timer is only checked not to break.)
  await send("minus", "10.1.0.1", at(12, 8, 5));
  const d = U + 2;
  const m = await days("minus", d - 1, d);
  assert.equal(row(m, d).views, 1n);
  assert.equal(row(m, d).visitors, 1n);
});
