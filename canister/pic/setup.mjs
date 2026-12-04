// Shared helpers of the PocketIC tests of the analytics canister.
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
import { PocketIc, PocketIcServer, createIdentity } from '@dfinity/pic';
import { AnonymousIdentity } from '@icp-sdk/core/agent';

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const canisterDir = resolve(here, '..');
const distDir = join(here, 'dist');

/** The Candid IDL factory of canister/analytics.did. */
export const idlFactory = ({ IDL }) => {
  const Count = IDL.Record({
    bounces: IDL.Nat,
    sessions: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const Row = IDL.Record({
    key: IDL.Text,
    sessions: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const DayRow = IDL.Record({
    bounces: IDL.Nat,
    day: IDL.Nat,
    sessions: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const EventRow = IDL.Record({ count: IDL.Nat, name: IDL.Text });
  const Stats = IDL.Record({
    browsers: IDL.Vec(Row),
    days: IDL.Vec(DayRow),
    devices: IDL.Vec(Row),
    events: IDL.Vec(EventRow),
    from: IDL.Nat,
    languages: IDL.Vec(Row),
    oses: IDL.Vec(Row),
    paths: IDL.Vec(Row),
    referrers: IDL.Vec(Row),
    site: IDL.Text,
    timeZones: IDL.Vec(Row),
    to: IDL.Nat,
    total: Count,
    utmSources: IDL.Vec(Row),
  });
  const SiteInfo = IDL.Record({
    id: IDL.Text,
    isPublic: IDL.Bool,
    origins: IDL.Vec(IDL.Text),
  });
  const HourRow = IDL.Record({
    bounces: IDL.Nat,
    hour: IDL.Nat,
    sessions: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const SiteHours = IDL.Record({ hours: IDL.Vec(HourRow), site: IDL.Text });
  const MinuteRow = IDL.Record({
    minute: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const Realtime = IDL.Record({ live: IDL.Nat, minutes: IDL.Vec(MinuteRow) });
  const HeaderField = IDL.Tuple(IDL.Text, IDL.Text);
  const HttpRequest = IDL.Record({
    body: IDL.Vec(IDL.Nat8),
    certificate_version: IDL.Opt(IDL.Nat16),
    headers: IDL.Vec(HeaderField),
    method: IDL.Text,
    url: IDL.Text,
  });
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
    delete_site_data: IDL.Func([IDL.Text], [], []),
    get_owners: IDL.Func([], [IDL.Vec(IDL.Principal)], ['query']),
    health: IDL.Func([], [IDL.Text], ['query']),
    hourly: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat], [IDL.Vec(HourRow)], ['query']),
    http_request: IDL.Func([HttpRequest], [HttpResponse], ['query']),
    http_request_update: IDL.Func([HttpUpdateRequest], [HttpResponse], []),
    list_public_sites: IDL.Func([], [IDL.Vec(IDL.Text)], ['query']),
    list_sites: IDL.Func([], [IDL.Vec(SiteInfo)], ['query']),
    live: IDL.Func([IDL.Text], [IDL.Nat], ['query']),
    overview: IDL.Func([IDL.Nat, IDL.Nat], [IDL.Vec(SiteHours)], ['query']),
    realtime: IDL.Func([IDL.Text], [Realtime], ['query']),
    remove_owner: IDL.Func([IDL.Principal], [], []),
    remove_site: IDL.Func([IDL.Text], [], []),
    set_owners: IDL.Func([IDL.Vec(IDL.Principal)], [], []),
    set_site_public: IDL.Func([IDL.Text, IDL.Bool], [], []),
    stats: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat], [Stats], ['query']),
  });
};

/** The sorted method names of the `service : { ... }` block of a .did file. */
export function didMethods(didPath = join(canisterDir, 'analytics.did')) {
  const text = readFileSync(didPath, 'utf8');
  const start = text.search(/^service\s*:/m);
  assert.ok(start >= 0, `no service block in ${didPath}`);
  const body = text.slice(text.indexOf('{', start) + 1);
  const names = [];
  for (const m of body.matchAll(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*\(/gm)) {
    names.push(m[1]);
  }
  return names.sort();
}

async function withLock(lockDir, fn) {
  mkdirSync(dirname(lockDir), { recursive: true });
  const deadline = Date.now() + 120_000;
  for (;;) {
    try {
      mkdirSync(lockDir);
      break;
    } catch (err) {
      if (err?.code !== 'EEXIST') throw err;
      try {
        if (Date.now() - statSync(lockDir).mtimeMs > 120_000) {
          rmSync(lockDir, { recursive: true, force: true });
          continue;
        }
      } catch {}
      if (Date.now() >= deadline) throw new Error(`timed out waiting for ${lockDir}`);
      await new Promise((r) => setTimeout(r, 50));
    }
  }
  try {
    return await fn();
  } finally {
    rmSync(lockDir, { recursive: true, force: true });
  }
}

/**
 * Compiles canisterDir/src/main.mo to outFile with the flags `mops build` uses for the
 * `@dfinity/motoko` recipe of canister.yaml (-c --idl --stable-types and the public candid
 * metadata), with the moc of that directory.
 */
export async function buildWasm(canisterDir, outFile) {
  const opts = { cwd: canisterDir, maxBuffer: 64 * 1024 * 1024 };
  const dest = resolve(outFile);
  const dir = dirname(dest);
  mkdirSync(dir, { recursive: true });
  await withLock(join(distDir, '.build.lock'), async () => {
    await run('mops', ['install'], opts);
    const { stdout: mocOut } = await run('mops', ['toolchain', 'bin', 'moc'], opts);
    const moc = mocOut.trim().split('\n').pop().trim();
    const { stdout: sources } = await run('mops', ['sources'], opts);
    const tmp = mkdtempSync(join(dir, '.build-'));
    try {
      const tmpWasm = join(tmp, 'out.wasm');
      await run(
        moc,
        [
          '-c',
          '--idl',
          '--stable-types',
          '-o',
          tmpWasm,
          'src/main.mo',
          ...sources.trim().split(/\s+/).filter(Boolean),
          '--public-metadata',
          'candid:service',
          '--public-metadata',
          'candid:args',
        ],
        opts,
      );
      renameSync(tmpWasm, dest);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
  return outFile;
}

let head;
/** Builds canister/ of this checkout once per process to canister/pic/dist/head.wasm. */
export function headWasm() {
  head ??= buildWasm(canisterDir, join(distDir, 'head.wasm'));
  return head;
}

/** A started PocketIC instance; pic.tearDown() also stops its server. */
export async function startPic() {
  const server = await PocketIcServer.start();
  const pic = await PocketIc.create(server.getUrl());
  const tearDown = pic.tearDown.bind(pic);
  pic.tearDown = async () => {
    try {
      await tearDown();
    } finally {
      await server.stop();
    }
  };
  return pic;
}

const ids = {
  controller: createIdentity('analytics-pic-controller'),
  owner: createIdentity('analytics-pic-owner'),
  stranger: createIdentity('analytics-pic-stranger'),
  anonymous: new AnonymousIdentity(),
};
export function identities() {
  return ids;
}

/** Creates a canister controlled only by the controller, installs wasmPath, returns its actor. */
export async function installCanister(pic, wasmPath, idl = idlFactory) {
  const { controller } = identities();
  const { actor, canisterId } = await pic.setupCanister({
    idlFactory: idl,
    wasm: wasmPath,
    controllers: [controller.getPrincipal()],
    sender: controller.getPrincipal(),
  });
  actor.setIdentity(controller);
  return { actor, canisterId };
}

/** Upgrades the canister as the controller, keeping the main memory (EOP). */
export async function upgradeCanister(pic, canisterId, wasmPath) {
  await pic.upgradeCanister({
    canisterId,
    wasm: wasmPath,
    sender: identities().controller.getPrincipal(),
    upgradeModeOptions: {
      skip_pre_upgrade: [],
      wasm_memory_persistence: [{ keep: null }],
    },
  });
}

/** Sends one beacon to /e?site=<site>; returns the HTTP status code. */
export async function beacon(actor, { site, origin, ip, userAgent, body }) {
  const res = await actor.http_request_update({
    method: 'POST',
    url: `/e?site=${site}`,
    headers: [
      ['origin', origin],
      ['x-real-ip', ip],
      ['user-agent', userAgent],
      ['content-type', 'text/plain'],
    ],
    body: new TextEncoder().encode(body),
    certificate_version: [],
  });
  return Number(res.status_code);
}

/** Awaits a promise that must reject; returns the message text. */
export async function trapMessage(promise) {
  try {
    await promise;
  } catch (e) {
    return String(e?.message ?? e);
  }
  assert.fail('expected the call to trap, but it succeeded');
}
