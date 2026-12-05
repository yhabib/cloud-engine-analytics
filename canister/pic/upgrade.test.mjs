// Upgrades from released versions of the canister to HEAD and checks that the data is kept.
import { test } from 'node:test';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import {
  idlFactory,
  headWasm,
  startPic,
  identities,
  installCanister,
  upgradeCanister,
  beacon,
} from './setup.mjs';
import { baseVersions, baseWasm } from './base.mjs';

// @dfinity/pic names the port file of its server after the parent pid, which all test files
// run by `node --test` share, so two files starting a server at once read each other's port.
// A private temp dir for this process keeps them apart.
process.env.TMPDIR = mkdtempSync(join(tmpdir(), 'cea-upgrade-'));

// Reduced IDLs: only the methods every base version has, with the older record types.
function reducedIdl(withBounces) {
  return ({ IDL }) => {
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
      add_owner: IDL.Func([IDL.Principal], [], []),
      add_site: IDL.Func([IDL.Text, IDL.Vec(IDL.Text)], [], []),
      set_site_public: IDL.Func([IDL.Text, IDL.Bool], [], []),
      get_owners: IDL.Func([], [IDL.Vec(IDL.Principal)], ['query']),
      list_sites: IDL.Func([], [IDL.Vec(SiteInfo)], ['query']),
      list_public_sites: IDL.Func([], [IDL.Vec(IDL.Text)], ['query']),
      http_request_update: IDL.Func([HttpUpdateRequest], [HttpResponse], []),
      stats: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat], [Stats], ['query']),
    });
  };
}

const START = Date.UTC(2026, 2, 10, 12, 0, 0);
const DAY_MS = 86_400_000;
const DAY1 = Math.floor(START / DAY_MS);
const DAY2 = DAY1 + 1;
const SITES = ['alpha', 'beta'];
const origin = (s) => `https://${s}.example`;
const form = (o) => new URLSearchParams(o).toString();

const versions = await baseVersions();
for (const version of versions) {
  test(`upgrade from ${version.name} to HEAD`, { timeout: 900_000 }, async () => {
    const wasm = await baseWasm(version);
    const did = readFileSync(join(import.meta.dirname, 'dist', 'base', version.name, 'canister', 'analytics.did'), 'utf8');
    const hasBounces = /\bbounces\b/.test(did);
    const head = await headWasm();
    const { controller, owner } = identities();
    const pic = await startPic();
    try {
      await pic.setTime(START);
      await pic.tick();

      const { actor: old, canisterId } = await installCanister(pic, wasm, reducedIdl(false));
      const oldB = pic.createActor({ idlFactory: reducedIdl(true), canisterId });
      const asOwner = (a) => a.setIdentity(owner);
      asOwner(oldB);
      old.setIdentity(controller);
      await old.add_owner(owner.getPrincipal());
      asOwner(old);
      await old.add_site('alpha', [origin('alpha')]);
      await old.add_site('beta', [origin('beta')]);
      await old.set_site_public('beta', true);

      const send = async (site, ip, ua, o) =>
        assert.equal(await beacon(old, { site, origin: origin(site), ip, userAgent: ua, body: form(o) }), 204);
      const ua = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/120.0 Safari/537.36';
      const mobile = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1';
      for (const day of [0, 1]) {
        if (day) await pic.advanceTime(DAY_MS);
        await pic.tick();
        for (const site of SITES) {
          await send(site, '10.0.0.1', ua, { p: '/', r: 'https://news.example/post', l: 'en', z: 'Europe/Zurich' });
          await send(site, '10.0.0.1', ua, { p: '/docs/', l: 'en', z: 'Europe/Zurich' });
          await send(site, '10.0.0.2', mobile, { p: '/', u: 'newsletter', l: 'de', z: 'Europe/Berlin' });
          await send(site, '10.0.0.3', ua, { p: '/pricing', r: 'https://search.example/?q=x' });
          await send(site, '10.0.0.3', ua, { n: 'signup', p: '/pricing' });
        }
      }

      const read = async (a, extra = {}) => {
        const stats = {};
        for (const site of SITES) stats[site] = await a.stats(site, BigInt(DAY1), BigInt(DAY2));
        return { stats, ...extra };
      };
      const before = {
        owners: await old.get_owners(),
        sites: await old.list_sites(),
        pub: await old.list_public_sites(),
      };
      const statsBefore = (await read(old)).stats;
      const statsBeforeB = hasBounces ? (await read(oldB)).stats : null;
      for (const site of SITES) {
        assert.equal(statsBefore[site].days.length, 2);
        assert.equal(statsBefore[site].total.views, 8n);
        assert.ok(statsBefore[site].paths.length >= 3);
        assert.ok(statsBefore[site].events.length >= 1);
      }

      const check = async (actor, label) => {
        const now = (await read(actor)).stats;
        for (const site of SITES) {
          const a = now[site];
          const b = statsBefore[site];
          const strip = ({ bounces, ...r }) => r;
          assert.deepEqual(strip(a.total), strip(b.total), `${label} ${site} total`);
          assert.deepEqual(a.days.map(strip), b.days.map(strip), `${label} ${site} days`);
          assert.deepEqual(a.paths, b.paths, `${label} ${site} paths`);
          assert.deepEqual(a.referrers, b.referrers, `${label} ${site} referrers`);
          // Events stored before visitors existed keep their count and have 0 visitors.
          assert.deepEqual(a.events.map(({ visitors, ...r }) => r), b.events, `${label} ${site} events`);
          if (hasBounces) {
            const bb = statsBeforeB[site];
            assert.equal(a.total.bounces, bb.total.bounces, `${label} ${site} total bounces`);
            assert.deepEqual(a.days.map((d) => d.bounces), bb.days.map((d) => d.bounces), `${label} ${site} day bounces`);
          } else {
            assert.equal(a.total.bounces, 0n, `${label} ${site} total bounces`);
            for (const d of a.days) assert.equal(d.bounces, 0n, `${label} ${site} day bounces`);
          }
        }
      };

      await upgradeCanister(pic, canisterId, head);
      const actor = pic.createActor({ idlFactory, canisterId });
      actor.setIdentity(owner);
      const expectedSites = before.sites.map((s) => ({ ...s, pathPatterns: [] }));
      assert.deepEqual(await actor.get_owners(), before.owners);
      assert.deepEqual(await actor.list_sites(), expectedSites);
      assert.deepEqual(await actor.list_public_sites(), before.pub);
      await check(actor, 'after upgrade');

      // Still works.
      const status = await beacon(actor, {
        site: 'alpha',
        origin: origin('alpha'),
        ip: '10.0.0.9',
        userAgent: ua,
        body: form({ p: '/new' }),
      });
      assert.equal(status, 204);
      const grown = await actor.stats('alpha', BigInt(DAY1), BigInt(DAY2));
      assert.equal(grown.total.views, statsBefore.alpha.total.views + 1n);
      const hour = BigInt(Math.floor((START + DAY_MS) / 3_600_000));
      await actor.hourly('alpha', hour - 24n, hour + 1n);
      await actor.overview(hour - 24n, hour + 1n);

      // Second upgrade: nothing is lost. The extra view is on day 2, so compare day 1 and totals.
      await upgradeCanister(pic, canisterId, head);
      const again = pic.createActor({ idlFactory, canisterId });
      again.setIdentity(owner);
      const s2 = await again.stats('alpha', BigInt(DAY1), BigInt(DAY2));
      assert.deepEqual(s2.total, grown.total);
      assert.deepEqual(s2.days, grown.days);
      assert.deepEqual(s2.paths, grown.paths);
      const sb = await again.stats('beta', BigInt(DAY1), BigInt(DAY2));
      assert.deepEqual(sb.days, (await actor.stats('beta', BigInt(DAY1), BigInt(DAY2))).days);
      assert.deepEqual(await again.list_sites(), expectedSites);
      assert.deepEqual(await again.get_owners(), before.owners);
    } finally {
      await pic.tearDown();
    }
  });
}
