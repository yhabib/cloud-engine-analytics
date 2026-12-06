import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { after, test } from "node:test";
import { baseWasm, preCleanup } from "./base.mjs";
import {
  beacon,
  buildWasm,
  headWasm,
  identities,
  idlFactory,
  installCanister,
  okOf,
  startPic,
  upgradeCanister,
} from "./setup.mjs";

// Give this test process its own PocketIC server port file.
const temp = mkdtempSync(join(tmpdir(), "cea-stable-cleanup-"));
process.env.TMPDIR = temp;
after(() => rmSync(temp, { recursive: true, force: true }));

const START = Date.UTC(2026, 2, 10, 12);
const APRIL = Date.UTC(2026, 3, 2, 12);
const DAY_MS = 86_400_000;
const dayOf = (ms) => Math.floor(ms / DAY_MS);
const MARCH_FIRST = dayOf(Date.UTC(2026, 2, 1));
const MARCH_LAST = dayOf(Date.UTC(2026, 3, 1)) - 1;
// Rollup.close processes three days per accepted beacon within the 396-day retention window.
const ROLL_BEACONS = Math.ceil((MARCH_LAST - (dayOf(APRIL) + 1 - 396) + 1) / 3);
const SITES = ["alpha", "beta"];
const PATTERNS = ["/docs/:id"];
const origin = (site) => `https://${site}.example`;

function fullStatsIdl({ IDL }) {
  const PageRow = IDL.Record({
    bounces: IDL.Nat,
    exits: IDL.Nat,
    key: IDL.Text,
    sessions: IDL.Nat,
    views: IDL.Nat,
  });
  return idlFactory({
    IDL: {
      ...IDL,
      // The shared fixture omits these fields from Stats.
      Record: (fields) =>
        IDL.Record(
          "eventDays" in fields
            ? { ...fields, rejected: IDL.Nat, pages: IDL.Vec(PageRow), exitPages: IDL.Vec(PageRow) }
            : fields,
        ),
    },
  });
}

function send(actor, site, ip, fields = { p: "/" }) {
  return beacon(actor, {
    site,
    origin: origin(site),
    ip,
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/120.0 Safari/537.36",
    body: new URLSearchParams(fields).toString(),
  });
}

async function snapshot(actor) {
  const stats = async (from, to) =>
    Promise.all(SITES.map(async (site) => okOf(await actor.stats(site, BigInt(from), BigInt(to)))));
  return {
    daily: await stats(dayOf(START), dayOf(START) + 1),
    monthly: await stats(MARCH_FIRST, MARCH_LAST),
    sites: okOf(await actor.list_sites()),
    publicSites: await actor.list_public_sites(),
    owners: okOf(await actor.get_owners()),
    viewers: await Promise.all(SITES.map((site) => actor.list_viewers(site))),
  };
}

test("daily and monthly analytics and site settings survive cleanup and a second upgrade", {
  timeout: 900_000,
}, async (t) => {
  const oldWasm = await baseWasm(preCleanup);
  const head = await headWasm();
  const { controller, owner, stranger: viewer } = identities();
  const pic = await startPic();
  t.after(() => pic.tearDown());
  await pic.setTime(START);
  await pic.tick();

  const { actor, canisterId } = await installCanister(pic, oldWasm, fullStatsIdl);
  okOf(await actor.add_owner(controller.getPrincipal()));
  okOf(await actor.add_owner(owner.getPrincipal()));
  actor.setIdentity(owner);
  for (const site of SITES) okOf(await actor.add_site(site, [origin(site)]));
  okOf(await actor.set_site_public("beta", true));
  await actor.add_viewer("alpha", viewer.getPrincipal());
  await actor.set_path_patterns("alpha", PATTERNS);

  for (const day of [0, 1]) {
    if (day) await pic.advanceTime(DAY_MS);
    await pic.tick();
    for (const site of SITES) {
      const view = { p: "/docs/start", r: "https://news.example", u: "newsletter", l: "en", z: "UTC" };
      assert.equal(await send(actor, site, "10.0.0.1", view), 204);
      assert.equal(await send(actor, site, "10.0.0.1", { n: "signup", p: view.p }), 204);
      for (let i = 0; i < 30; i++) {
        assert.equal(await send(actor, site, "10.0.0.2", { p: "/pricing" }), 204);
      }
      assert.equal(await send(actor, site, "10.0.0.2"), 429);
    }
  }

  await pic.setTime(APRIL);
  await pic.tick(2);
  for (let i = 0; i < ROLL_BEACONS; i++) {
    assert.equal(await send(actor, SITES[i % SITES.length], `10.1.0.${i + 1}`), 204);
  }

  const before = await snapshot(actor);
  assert.deepEqual(before.publicSites, ["beta"]);
  assert.deepEqual(before.sites.find(({ id }) => id === "alpha").pathPatterns, PATTERNS);
  assert.deepEqual(before.viewers, [[viewer.getPrincipal()], []]);
  assert.equal(before.owners.length, 2);
  for (const [index, daily] of before.daily.entries()) {
    assert.equal(daily.days.length, 2);
    assert.equal(daily.total.views, 62n);
    assert.equal(daily.rejected, 2n);
    assert.ok(daily.pages.length > 0);
    assert.deepEqual(before.monthly[index].paths, daily.paths);
    assert.deepEqual(before.monthly[index].events, daily.events);
    assert.equal(before.monthly[index].rejected, daily.rejected);
  }

  await upgradeCanister(pic, canisterId, head);
  assert.deepEqual(await snapshot(actor), before, "after cleanup");
  // Let the install-code instruction budget recover before upgrading again.
  await pic.advanceTime(5 * 60_000);
  await pic.tick();
  await upgradeCanister(pic, canisterId, head);
  assert.deepEqual(await snapshot(actor), before, "after upgrading HEAD again");
});

test("upgrading picks up a changed visitor limit", { timeout: 900_000 }, async (t) => {
  const head = await headWasm();
  const source = resolve(import.meta.dirname, "..");
  const copy = join(temp, "canister");
  cpSync(source, copy, {
    recursive: true,
    filter: (path) => !["pic", ".mops"].includes(basename(path)),
  });
  const beaconSource = join(copy, "src", "Beacon.mo");
  const original = readFileSync(beaconSource, "utf8");
  const changed = original.replace(/(let visitorLimitPerMinute : Nat = )\d+;/, (_, prefix) => `${prefix}5;`);
  assert.notEqual(changed, original, "visitor limit constant must be replaced");
  writeFileSync(beaconSource, changed);
  const changedWasm = await buildWasm(copy, join(temp, "changed-limit.wasm"));

  const pic = await startPic();
  t.after(() => pic.tearDown());
  await pic.setTime(START);
  await pic.tick();
  const { actor, canisterId } = await installCanister(pic, head);
  okOf(await actor.add_owner(identities().controller.getPrincipal()));
  okOf(await actor.add_site("alpha", [origin("alpha")]));

  const hit = () => send(actor, "alpha", "10.0.0.1");
  for (let i = 0; i < 6; i++) assert.equal(await hit(), 204);
  await pic.advanceTime(5 * 60_000);
  await pic.tick();
  await upgradeCanister(pic, canisterId, changedWasm);
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push(await hit());
  assert.deepEqual(statuses, [204, 204, 204, 204, 204, 429]);
});
