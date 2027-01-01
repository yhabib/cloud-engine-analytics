// Upgrades from released versions of the canister to HEAD and checks that the data is kept.
import { test } from "node:test";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { idlFactory } from "../../shared/api.ts";
import {
  idlFactory as picIdlFactory,
  headWasm,
  startPic,
  identities,
  installCanister,
  upgradeCanister,
  beacon,
  okOf,
  runTimers,
  setupCodes,
} from "./setup.mjs";
import { baseVersions, baseWasm, MIGRATION } from "./base.mjs";

// @dfinity/pic names the port file of its server after the parent pid, which all test files
// run by `node --test` share, so two files starting a server at once read each other's port.
// A private temp dir for this process keeps them apart.
process.env.TMPDIR = mkdtempSync(join(tmpdir(), "cea-upgrade-"));

// Keep shared record fields for comparisons and decode each baseline's return types.
function reducedIdl({ withBounces, withResults, hasDurations, hasViewers = false, viewerResults = false }) {
  return ({ IDL }) => {
    const result = (type) => [IDL.Variant({ ok: type, err: IDL.Text })];
    const update = withResults ? result(IDL.Null) : [];
    const query = withResults ? result : (type) => [type];
    const b = withBounces ? { bounces: IDL.Nat } : {};
    const Count = IDL.Record({ ...b, sessions: IDL.Nat, views: IDL.Nat, visitors: IDL.Nat });
    const Row = IDL.Record({
      key: IDL.Text,
      sessions: IDL.Nat,
      views: IDL.Nat,
      visitors: IDL.Nat,
    });
    const DayRow = IDL.Record({
      ...b,
      day: IDL.Nat,
      sessions: IDL.Nat,
      views: IDL.Nat,
      visitors: IDL.Nat,
    });
    const EventRow = IDL.Record({ count: IDL.Nat, name: IDL.Text });
    const Stats = IDL.Record({
      days: IDL.Vec(DayRow),
      ...(hasDurations ? { durations: IDL.Vec(IDL.Record({ day: IDL.Nat, seconds: IDL.Nat })) } : {}),
      events: IDL.Vec(EventRow),
      paths: IDL.Vec(Row),
      referrers: IDL.Vec(Row),
      total: Count,
    });
    const SiteInfo = IDL.Record({
      id: IDL.Text,
      isPublic: IDL.Bool,
      origins: IDL.Vec(IDL.Text),
    });
    const HeaderField = IDL.Tuple(IDL.Text, IDL.Text);
    const HttpUpdateRequest = IDL.Record({
      body: IDL.Vec(IDL.Nat8),
      headers: IDL.Vec(HeaderField),
      method: IDL.Text,
      url: IDL.Text,
    });
    const HttpResponse = IDL.Record({
      body: IDL.Vec(IDL.Nat8),
      headers: IDL.Vec(HeaderField),
      status_code: IDL.Nat16,
      upgrade: IDL.Opt(IDL.Bool),
    });
    return IDL.Service({
      add_owner: IDL.Func([IDL.Principal], update, []),
      ...(hasViewers
        ? {
            // The viewer methods got their Result later than the other methods.
            add_viewer: IDL.Func([IDL.Text, IDL.Principal], viewerResults ? result(IDL.Null) : [], []),
            list_viewers: IDL.Func(
              [IDL.Text],
              viewerResults ? result(IDL.Vec(IDL.Principal)) : [IDL.Vec(IDL.Principal)],
              ["query"],
            ),
          }
        : {}),
      add_site: IDL.Func([IDL.Text, IDL.Vec(IDL.Text)], update, []),
      set_site_public: IDL.Func([IDL.Text, IDL.Bool], update, []),
      get_owners: IDL.Func([], query(IDL.Vec(IDL.Principal)), ["query"]),
      list_sites: IDL.Func([], query(IDL.Vec(SiteInfo)), ["query"]),
      list_public_sites: IDL.Func([], [IDL.Vec(IDL.Text)], ["query"]),
      http_request_update: IDL.Func([HttpUpdateRequest], [HttpResponse], []),
      stats: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat], query(Stats), ["query"]),
    });
  };
}

// The site_time_zone method with `since`; setup.mjs decodes the record without it.
const sinceIdl = ({ IDL }) => {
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
};
const PLUS13 = [{ from: 0n, minutes: 780n }];

const START = Date.UTC(2026, 2, 10, 12, 0, 0);
const DAY_MS = 86_400_000;
const DAY1 = Math.floor(START / DAY_MS);
const DAY2 = DAY1 + 1;
// March 2026 is the month rolled up before the upgrade (see the month check below).
const MARCH_FIRST = Math.floor(Date.UTC(2026, 2, 1) / DAY_MS);
const MARCH_LAST = Math.floor(Date.UTC(2026, 3, 1) / DAY_MS) - 1;
const APRIL_NOW = Date.UTC(2026, 3, 2, 12, 0, 0);
const APRIL_DAY = Math.floor(APRIL_NOW / DAY_MS);
// Rollup.close rolls at most 3 closed days per accepted beacon, from max(upTo, oldestDay(today)),
// where oldestDay(today) = today + 1 - 396. Enough beacons to pass the end of March, plus a margin.
const MAX_DAYS_PER_CLOSE = 3;
const OLDEST_APRIL = APRIL_DAY + 1 - 396;
const ROLL_BEACONS = Math.ceil((MARCH_LAST - OLDEST_APRIL + 1) / MAX_DAYS_PER_CLOSE) + 10;
const SITES = ["alpha", "beta"];
const origin = (s) => `https://${s}.example`;
const form = (o) => new URLSearchParams(o).toString();

const versions = await baseVersions();
for (const version of versions) {
  test(`upgrade from ${version.name} to HEAD`, { timeout: 900_000 }, async () => {
    const wasm = await baseWasm(version);
    const did = readFileSync(
      join(import.meta.dirname, "dist", "base", version.name, "canister", "analytics.did"),
      "utf8",
    );
    const hasBounces = /\bbounces\b/.test(did);
    const hasDurations = /\bdurations\b/.test(did);
    const withResults = /\bget_owners\s*:\s*\(\)\s*->\s*\(\w*Result(?:_\d+)?\)/.test(did);
    const hasViewers = /\badd_viewer\b/.test(did);
    const viewerResults = /\blist_viewers\s*:\s*\([^)]*\)\s*->\s*\(\w*Result(?:_\d+)?\)/.test(did);
    const readViewers = viewerResults ? okOf : (value) => value;
    const readBase = withResults ? okOf : (value) => value;
    const head = await headWasm();
    const { controller, owner, stranger } = identities();
    const pic = await startPic();
    try {
      await pic.setTime(START);
      await pic.tick();

      const { actor: old, canisterId } = await installCanister(
        pic,
        wasm,
        reducedIdl({ withBounces: false, withResults, hasDurations, hasViewers, viewerResults }),
      );
      const oldB = pic.createActor({
        idlFactory: reducedIdl({ withBounces: true, withResults, hasDurations }),
        canisterId,
      });
      const asOwner = (a) => a.setIdentity(owner);
      asOwner(oldB);
      old.setIdentity(controller);
      readBase(await old.add_owner(owner.getPrincipal()));
      asOwner(old);
      readBase(await old.add_site("alpha", [origin("alpha")]));
      readBase(await old.add_site("beta", [origin("beta")]));
      readBase(await old.set_site_public("beta", true));
      if (hasViewers) readViewers(await old.add_viewer("alpha", stranger.getPrincipal()));

      const send = async (site, ip, ua, o) =>
        assert.equal(await beacon(old, { site, origin: origin(site), ip, userAgent: ua, body: form(o) }), 204);
      const ua = "Mozilla/5.0 (X11; Linux x86_64) Chrome/120.0 Safari/537.36";
      const mobile = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1";
      for (const day of [0, 1]) {
        if (day) await pic.advanceTime(DAY_MS);
        await pic.tick();
        for (const site of SITES) {
          await send(site, "10.0.0.1", ua, { p: "/", r: "https://news.example/post", l: "en", z: "Europe/Zurich" });
          if (hasDurations) {
            await pic.advanceTime(10_000);
            await pic.tick();
          }
          await send(site, "10.0.0.1", ua, { p: "/docs/", l: "en", z: "Europe/Zurich" });
          await send(site, "10.0.0.2", mobile, { p: "/", u: "newsletter", l: "de", z: "Europe/Berlin" });
          await send(site, "10.0.0.3", ua, { p: "/pricing", r: "https://search.example/?q=x" });
          await send(site, "10.0.0.3", ua, { n: "signup", p: "/pricing" });
        }
      }

      // Roll up March 2026 on the old version: move into April and send accepted beacons, one
      // visitor (IP) each so no rate limit applies. They land on the April day only.
      await pic.setTime(APRIL_NOW);
      await pic.tick();
      await pic.tick();
      for (let i = 0; i < ROLL_BEACONS; i++) {
        await send(SITES[i % 2], `10.1.${i >> 8}.${i & 255}`, ua, { p: "/roll" });
      }

      // Pre-Result baselines return plain records. Newer baselines and HEAD return Results.
      const val = (r) => ("ok" in r || "err" in r ? okOf(r) : r);
      const read = async (a, extra = {}) => {
        const stats = {};
        for (const site of SITES) stats[site] = val(await a.stats(site, BigInt(DAY1), BigInt(DAY2)));
        return { stats, ...extra };
      };
      const before = {
        owners: readBase(await old.get_owners()),
        sites: readBase(await old.list_sites()),
        pub: await old.list_public_sites(),
        viewers: hasViewers ? readViewers(await old.list_viewers("alpha")) : [],
      };
      const statsBefore = (await read(old)).stats;
      const statsBeforeB = hasBounces ? (await read(oldB)).stats : null;
      for (const site of SITES) {
        assert.equal(statsBefore[site].days.length, 2);
        assert.equal(statsBefore[site].total.views, 8n);
        assert.ok(statsBefore[site].paths.length >= 3);
        assert.ok(statsBefore[site].events.length >= 1);
        if (hasDurations) {
          assert.deepEqual(statsBefore[site].durations, [
            { day: BigInt(DAY1), seconds: 10n },
            { day: BigInt(DAY2), seconds: 10n },
          ]);
        }
      }

      // Month check. Limit: the public API cannot see `upTo`, and a dropped rollup would be rebuilt
      // from `days`, so this proves that the rolled-up data reads back unchanged, not that the
      // `months` variable itself was kept.
      const readMarch = async (a) => {
        const m = {};
        for (const site of SITES) m[site] = val(await a.stats(site, BigInt(MARCH_FIRST), BigInt(MARCH_LAST)));
        return m;
      };
      const marchBefore = await readMarch(old);
      const marchBeforeB = hasBounces ? await readMarch(oldB) : null;
      for (const site of SITES) {
        // With the rollup in place the dimension lists come from it: they hold the DAY1..DAY2 data.
        assert.deepEqual(marchBefore[site].paths, statsBefore[site].paths, `${site} march paths`);
        assert.deepEqual(marchBefore[site].referrers, statsBefore[site].referrers, `${site} march referrers`);
        assert.deepEqual(marchBefore[site].events, statsBefore[site].events, `${site} march events`);
      }
      const checkMonths = async (actor, label, dayStats) => {
        const now = await readMarch(actor);
        for (const site of SITES) {
          const a = now[site];
          const b = marchBefore[site];
          const strip = ({ bounces, ...r }) => r;
          assert.deepEqual(strip(a.total), strip(b.total), `${label} ${site} march total`);
          assert.deepEqual(a.days.map(strip), b.days.map(strip), `${label} ${site} march days`);
          assert.deepEqual(a.durations, hasDurations ? b.durations : [], `${label} ${site} march durations`);
          assert.deepEqual(a.durations, dayStats[site].durations, `${label} ${site} month and day durations`);
          assert.deepEqual(a.paths, b.paths, `${label} ${site} march paths`);
          assert.deepEqual(a.referrers, b.referrers, `${label} ${site} march referrers`);
          assert.deepEqual(
            a.events.map(({ visitors, ...r }) => r),
            b.events,
            `${label} ${site} march events`,
          );
          if (hasBounces) {
            const bb = marchBeforeB[site];
            assert.equal(a.total.bounces, bb.total.bounces, `${label} ${site} march total bounces`);
            assert.deepEqual(
              a.days.map((d) => d.bounces),
              bb.days.map((d) => d.bounces),
              `${label} ${site} march day bounces`,
            );
          } else {
            assert.equal(a.total.bounces, 0n, `${label} ${site} march total bounces`);
            for (const d of a.days) assert.equal(d.bounces, 0n, `${label} ${site} march day bounces`);
          }
        }
      };

      const check = async (actor, label) => {
        const now = (await read(actor)).stats;
        for (const site of SITES) {
          const a = now[site];
          const b = statsBefore[site];
          const strip = ({ bounces, ...r }) => r;
          assert.deepEqual(strip(a.total), strip(b.total), `${label} ${site} total`);
          assert.deepEqual(a.days.map(strip), b.days.map(strip), `${label} ${site} days`);
          assert.deepEqual(a.durations, hasDurations ? b.durations : [], `${label} ${site} durations`);
          assert.deepEqual(a.paths, b.paths, `${label} ${site} paths`);
          assert.deepEqual(a.referrers, b.referrers, `${label} ${site} referrers`);
          // Events stored before visitors existed keep their count and have 0 visitors.
          assert.deepEqual(
            a.events.map(({ visitors, ...r }) => r),
            b.events,
            `${label} ${site} events`,
          );
          if (hasBounces) {
            const bb = statsBeforeB[site];
            assert.equal(a.total.bounces, bb.total.bounces, `${label} ${site} total bounces`);
            assert.deepEqual(
              a.days.map((d) => d.bounces),
              bb.days.map((d) => d.bounces),
              `${label} ${site} day bounces`,
            );
          } else {
            assert.equal(a.total.bounces, 0n, `${label} ${site} total bounces`);
            for (const d of a.days) assert.equal(d.bounces, 0n, `${label} ${site} day bounces`);
          }
        }
        await checkMonths(actor, label, now);
      };

      await upgradeCanister(pic, canisterId, head);
      const actor = pic.createActor({ idlFactory, canisterId });
      actor.setIdentity(owner);
      const expectedSites = before.sites.map((s) => ({ ...s, pathPatterns: [] }));
      assert.deepEqual(okOf(await actor.get_owners()), before.owners);
      assert.deepEqual(okOf(await actor.list_sites()), expectedSites);
      assert.deepEqual(await actor.list_public_sites(), before.pub);
      if (hasViewers) assert.equal(before.viewers.length, 1);
      assert.deepEqual(okOf(await actor.list_viewers("alpha")), before.viewers);
      // The canister has an owner: the upgrade makes no setup code and writes no log line, and no invite exists.
      await runTimers(pic);
      assert.deepEqual(await setupCodes(pic, canisterId), []);
      const access = pic.createActor({ idlFactory: picIdlFactory, canisterId });
      access.setIdentity(owner);
      assert.equal(await access.has_owner(), true);
      assert.deepEqual(okOf(await access.list_invites()), []);
      await check(actor, "after upgrade");

      // The shared API factory decodes durations. Use the PocketIC factory to send HTTP beacons.
      const ingress = pic.createActor({ idlFactory: picIdlFactory, canisterId });
      const sendHead = (ip, path) =>
        beacon(ingress, { site: "alpha", origin: origin("alpha"), ip, userAgent: ua, body: form({ p: path }) });
      const readApril = async (a) => okOf(await a.stats("alpha", BigInt(APRIL_DAY), BigInt(APRIL_DAY)));
      const aprilBefore = await readApril(actor);
      const march = (await read(actor)).stats.alpha;
      assert.equal(await sendHead("10.0.0.9", "/new"), 204);
      await pic.advanceTime(40_000);
      await pic.tick();
      assert.equal(await sendHead("10.0.0.9", "/new"), 204);
      const aprilAfter = await readApril(actor);
      assert.equal(aprilAfter.total.views, aprilBefore.total.views + 2n);
      assert.deepEqual(aprilAfter.durations, [
        { day: BigInt(APRIL_DAY), seconds: (aprilBefore.durations[0]?.seconds ?? 0n) + 40n },
      ]);
      const grown = (await read(actor)).stats.alpha;
      assert.deepEqual(grown.days, march.days);
      assert.deepEqual(grown.total, march.total);
      const hour = BigInt(Math.floor(APRIL_NOW / 3_600_000));
      okOf(await actor.hourly("alpha", hour - 24n, hour + 1n));
      okOf(await actor.overview(hour - 24n, hour + 1n));

      // Second upgrade (head to head): nothing is lost and a new beacon is counted.
      await upgradeCanister(pic, canisterId, head);
      const again = pic.createActor({ idlFactory, canisterId });
      again.setIdentity(owner);
      const s2 = okOf(await again.stats("alpha", BigInt(DAY1), BigInt(DAY2)));
      assert.deepEqual(s2.total, grown.total);
      assert.deepEqual(s2.days, grown.days);
      assert.deepEqual(s2.paths, grown.paths);
      const sb = okOf(await again.stats("beta", BigInt(DAY1), BigInt(DAY2)));
      assert.deepEqual(sb.days, okOf(await actor.stats("beta", BigInt(DAY1), BigInt(DAY2))).days);
      assert.deepEqual(okOf(await again.list_sites()), expectedSites);
      assert.deepEqual(okOf(await again.get_owners()), before.owners);
      assert.deepEqual(okOf(await again.list_viewers("alpha")), before.viewers);
      await runTimers(pic);
      assert.deepEqual(await setupCodes(pic, canisterId), []);
      const aprilAgain = await readApril(again);
      assert.equal(aprilAgain.total.views, aprilAfter.total.views);
      assert.deepEqual(aprilAgain.durations, aprilAfter.durations);
      await check(again, "after second upgrade");
      assert.equal(await sendHead("10.0.0.10", "/new2"), 204);
      assert.equal((await readApril(again)).total.views, aprilAfter.total.views + 1n);

      // The site has no zone after the upgrade, so today's views stayed on the UTC day (checked above
      // with readApril). Setting a zone then gives `since`: the first day cut in the zone.
      const tz = pic.createActor({ idlFactory: sinceIdl, canisterId });
      tz.setIdentity(owner);
      assert.deepEqual(okOf(await tz.site_time_zone("beta")).since, []);
      okOf(await again.set_site_time_zone("beta", "Pacific/Auckland", PLUS13));
      // 12:00Z is already the next day at UTC+13.
      assert.deepEqual(okOf(await tz.site_time_zone("beta")).since, [BigInt(APRIL_DAY + 1)]);
    } finally {
      await pic.tearDown();
    }
  });
}

test("an old build without an owner gets a code on the upgrade", { timeout: 900_000 }, async () => {
  const old = await baseWasm({ name: "migration", ref: MIGRATION });
  const pic = await startPic();
  try {
    const { actor, canisterId } = await installCanister(pic, old);
    await runTimers(pic);
    assert.deepEqual(await setupCodes(pic, canisterId), []);
    await upgradeCanister(pic, canisterId, await headWasm());
    await runTimers(pic);
    const codes = await setupCodes(pic, canisterId);
    assert.equal(codes.length, 1);
    actor.setIdentity(identities().stranger);
    okOf(await actor.claim_owner(codes[0]));
    assert.equal(await actor.has_owner(), true);
  } finally {
    await pic.tearDown();
  }
});

test("upgrade from HEAD to HEAD keeps the raw hit rows and keeps adding rows", { timeout: 300_000 }, async () => {
  const head = await headWasm();
  const { controller, owner } = identities();
  const pic = await startPic();
  try {
    await pic.setTime(START);
    await pic.tick();
    const { actor, canisterId } = await installCanister(pic, head);
    actor.setIdentity(controller);
    okOf(await actor.add_owner(owner.getPrincipal()));
    actor.setIdentity(owner);
    okOf(await actor.add_site("alpha", [origin("alpha")]));
    const ua = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
    const send = (ip, o) => beacon(actor, { site: "alpha", origin: origin("alpha"), ip, userAgent: ua, body: form(o) });
    assert.equal(await send("10.1.0.1", { p: "/a" }), 204);
    assert.equal(await send("10.1.0.2", { p: "/b" }), 204);
    assert.equal(await send("10.1.0.1", { n: "signup", v: "plug", p: "/a" }), 204);
    const days = async () => okOf(await actor.raw_hit_days("alpha")).map((d) => [d.day, d.rows, d.full]);
    const before = await days();
    assert.deepEqual(before, [[BigInt(DAY1), 3n, false]]);

    await upgradeCanister(pic, canisterId, head);
    assert.deepEqual(await days(), before);

    assert.equal(await send("10.1.0.3", { p: "/c" }), 204);
    assert.deepEqual(await days(), [[BigInt(DAY1), 4n, false]]);
  } finally {
    await pic.tearDown();
  }
});

test("upgrade from HEAD to HEAD keeps the day and since of a site, and its next local midnight resets it", {
  timeout: 300_000,
}, async () => {
  const head = await headWasm();
  const { controller, owner } = identities();
  const pic = await startPic();
  try {
    await pic.setTime(START);
    await pic.tick();
    const { actor, canisterId } = await installCanister(pic, head);
    actor.setIdentity(controller);
    okOf(await actor.add_owner(owner.getPrincipal()));
    actor.setIdentity(owner);
    okOf(await actor.add_site("alpha", [origin("alpha")]));
    const tz = pic.createActor({ idlFactory: sinceIdl, canisterId });
    tz.setIdentity(owner);
    const ua = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
    const send = () =>
      beacon(actor, { site: "alpha", origin: origin("alpha"), ip: "10.2.0.1", userAgent: ua, body: form({ p: "/a" }) });
    const days = async () =>
      okOf(await actor.stats("alpha", BigInt(DAY1), BigInt(DAY1 + 3))).days.map((d) => [d.day, d.views, d.visitors]);

    // At UTC+13 the site is already on day DAY1 + 1.
    okOf(await actor.set_site_time_zone("alpha", "Pacific/Auckland", PLUS13));
    assert.deepEqual(okOf(await tz.site_time_zone("alpha")).since, [BigInt(DAY1 + 1)]);
    assert.equal(await send(), 204);
    assert.deepEqual(await days(), [[BigInt(DAY1 + 1), 1n, 1n]]);

    await upgradeCanister(pic, canisterId, head);
    assert.deepEqual(okOf(await tz.site_time_zone("alpha")).since, [BigInt(DAY1 + 1)]);
    assert.deepEqual(await days(), [[BigInt(DAY1 + 1), 1n, 1n]]);
    // The day is kept: another beacon is on the same day, from the same visitor (same salt).
    assert.equal(await send(), 204);
    assert.deepEqual(await days(), [[BigInt(DAY1 + 1), 2n, 1n]]);

    // The local midnight of UTC+13 is 11:00Z on March 11 (the timer armed after the upgrade runs
    // then; a reset by it and one by the next beacon count the same, so this checks both together).
    await pic.setTime(Date.UTC(2026, 2, 11, 10, 59, 0));
    await pic.tick();
    await pic.advanceTime(2 * 60_000);
    await pic.tick();
    await pic.tick();
    assert.equal(await send(), 204);
    assert.deepEqual(await days(), [
      [BigInt(DAY1 + 1), 2n, 1n],
      [BigInt(DAY1 + 2), 1n, 1n],
    ]);
    assert.deepEqual(okOf(await tz.site_time_zone("alpha")).since, [BigInt(DAY1 + 1)]);
  } finally {
    await pic.tearDown();
  }
});

// v0.2.2 is the last release with one session map for all sites.
test("an upgrade from v0.2.2 keeps the sessions in progress of each site, and each midnight resets them", {
  timeout: 900_000,
}, async () => {
  const { controller, owner } = identities();
  const pic = await startPic();
  try {
    await pic.setTime(START);
    await pic.tick();
    const released = await baseWasm({ name: "v0.2.2", ref: "v0.2.2" });
    const { actor, canisterId } = await installCanister(pic, released);
    actor.setIdentity(controller);
    okOf(await actor.add_owner(owner.getPrincipal()));
    actor.setIdentity(owner);
    // One site ID starts with the other one.
    const sites = ["shop", "shop2"];
    for (const site of sites) okOf(await actor.add_site(site, [origin(site)]));
    const ua = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
    const send = async (site, ip, o) =>
      assert.equal(await beacon(actor, { site, origin: origin(site), ip, userAgent: ua, body: form(o) }), 204);
    const statsOf = async (site, day) => okOf(await actor.stats(site, BigInt(day), BigInt(day)));
    const filteredOf = async (site) => okOf(await actor.filtered_stats(site, BigInt(DAY1), BigInt(DAY1), []));
    const readAll = async () => {
      const all = {};
      for (const site of sites) all[site] = [await statsOf(site, DAY1), await filteredOf(site)];
      return all;
    };

    for (const site of sites) {
      await send(site, "10.3.0.1", { p: "/" });
      await send(site, "10.3.0.2", { p: "/" });
      await send(site, "10.3.0.2", { p: "/docs" });
      await send(site, "10.3.0.2", { n: "signup", p: "/docs" });
    }
    await send("shop2", "10.3.0.3", { p: "/pricing" });
    const before = await readAll();
    assert.deepEqual(before.shop[0].total, { views: 3n, sessions: 2n, visitors: 2n, bounces: 1n });
    assert.deepEqual(before.shop2[0].total, { views: 4n, sessions: 3n, visitors: 3n, bounces: 2n });

    await upgradeCanister(pic, canisterId, await headWasm());
    await runTimers(pic);
    assert.deepEqual(await readAll(), before);

    // The first visitor comes back: the same visitor and the same session, so one bounce less.
    await pic.advanceTime(60_000);
    await pic.tick();
    for (const site of sites) {
      await send(site, "10.3.0.1", { p: "/next" });
      const was = before[site][0].total;
      const want = { views: was.views + 1n, sessions: was.sessions, visitors: was.visitors, bounces: was.bounces - 1n };
      assert.deepEqual((await statsOf(site, DAY1)).total, want, site);
      assert.deepEqual((await filteredOf(site)).total, want, site);
    }
    // The session state is also kept by the next upgrade.
    const grown = await readAll();
    await upgradeCanister(pic, canisterId, await headWasm());
    await runTimers(pic);
    assert.deepEqual(await readAll(), grown);
    for (const site of sites) {
      await send(site, "10.3.0.2", { p: "/docs" });
      const { total } = await statsOf(site, DAY1);
      assert.deepEqual(
        [total.sessions, total.visitors],
        [grown[site][0].total.sessions, grown[site][0].total.visitors],
      );
    }

    const at = async (day) => {
      await pic.setTime((day * 86_400 + 60) * 1000);
      for (let i = 0; i < 10; i++) await pic.tick();
    };
    // After the midnight the visitor is new in both sites.
    await at(DAY1 + 1);
    for (const site of sites) {
      await send(site, "10.3.0.1", { p: "/" });
      const { total } = await statsOf(site, DAY1 + 1);
      assert.deepEqual(total, { views: 1n, sessions: 1n, visitors: 1n, bounces: 1n }, site);
    }
    // With no beacon, only the timer can drop the rows that are 90 days old. The second midnight shows
    // that the first one armed the timer again.
    const rowDays = async (site) => okOf(await actor.raw_hit_days(site)).map((d) => Number(d.day));
    for (const site of sites) assert.deepEqual(await rowDays(site), [DAY1, DAY1 + 1]);
    await at(DAY1 + 90);
    for (const site of sites) assert.deepEqual(await rowDays(site), [DAY1 + 1]);
    await at(DAY1 + 91);
    for (const site of sites) assert.deepEqual(await rowDays(site), []);
  } finally {
    await pic.tearDown();
  }
});
