// Shared helpers of the PocketIC tests of the analytics canister.
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, renameSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import assert from "node:assert/strict";
import { PocketIc, PocketIcServer, createIdentity } from "@dfinity/pic";
import { AnonymousIdentity } from "@icp-sdk/core/agent";

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const canisterDir = resolve(here, "..");
const distDir = join(here, "dist");

// @dfinity/pic names the port file of its server after process.ppid. All test files of one
// `node --test` have the same parent, so two files that start a server at the same time would
// read each other's port. With its own pid, each file has its own port file.
Object.defineProperty(process, "ppid", { value: process.pid, writable: true, enumerable: true, configurable: true });

/** The Candid IDL factory of canister/analytics.did, with `filtered_stats` as an old caller sees it (4 arguments). */
export const idlFactory = ({ IDL }) => buildIdl(IDL, false);

/** The same factory with the 5 arguments of `filtered_stats` (`recut : opt bool` last). */
export const idlFactoryWithRecut = ({ IDL }) => buildIdl(IDL, true);

/** The factory of a current client: `Filter` has `op : opt FilterOp`, and `filtered_stats` has the 4 arguments. */
export const idlFactoryWithOp = ({ IDL }) => buildIdl(IDL, false, true);

const buildIdl = (IDL, withRecut, withOp = false) => {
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
  const EventRow = IDL.Record({ count: IDL.Nat, name: IDL.Text, visitors: IDL.Nat });
  const EventDayRow = IDL.Record({ count: IDL.Nat, day: IDL.Nat, name: IDL.Text, visitors: IDL.Nat });
  const EngagementRow = IDL.Record({ count: IDL.Nat, depth: IDL.Nat, key: IDL.Text, seconds: IDL.Nat });
  const Stats = IDL.Record({
    browsers: IDL.Vec(Row),
    days: IDL.Vec(DayRow),
    devices: IDL.Vec(Row),
    engagement: IDL.Vec(EngagementRow),
    eventDays: IDL.Vec(EventDayRow),
    events: IDL.Vec(EventRow),
    from: IDL.Nat,
    languages: IDL.Vec(Row),
    oses: IDL.Vec(Row),
    paths: IDL.Vec(Row),
    referrers: IDL.Vec(Row),
    site: IDL.Text,
    timeZones: IDL.Vec(Row),
    countries: IDL.Vec(Row),
    to: IDL.Nat,
    total: Count,
    utmSources: IDL.Vec(Row),
    utmMediums: IDL.Vec(Row),
    utmCampaigns: IDL.Vec(Row),
    refs: IDL.Vec(Row),
  });
  const FilterOp = IDL.Variant({ is: IDL.Null, isNot: IDL.Null, contains: IDL.Null });
  // without `withOp`, the Filter of an old client (no `op`)
  const Filter = IDL.Record({
    dimension: IDL.Text,
    keys: IDL.Vec(IDL.Text),
    ...(withOp ? { op: IDL.Opt(FilterOp) } : {}),
  });
  const PageRow = IDL.Record({
    bounces: IDL.Nat,
    exits: IDL.Nat,
    key: IDL.Text,
    sessions: IDL.Nat,
    views: IDL.Nat,
  });
  const SiteInfo = IDL.Record({
    id: IDL.Text,
    isPublic: IDL.Bool,
    origins: IDL.Vec(IDL.Text),
    pathPatterns: IDL.Vec(IDL.Text),
  });
  const GoalKind = IDL.Variant({ event: IDL.Text, path: IDL.Text });
  const Goal = IDL.Record({ name: IDL.Text, kind: GoalKind, currency: IDL.Opt(IDL.Text) });
  const FunnelStep = IDL.Variant({ event: IDL.Text, path: IDL.Text });
  const Funnel = IDL.Record({ name: IDL.Text, steps: IDL.Vec(FunnelStep) });
  const HourRow = IDL.Record({
    bounces: IDL.Nat,
    hour: IDL.Nat,
    sessions: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const SiteHours = IDL.Record({ hours: IDL.Vec(HourRow), site: IDL.Text });
  const FilteredStats = IDL.Record({
    browsers: IDL.Vec(Row),
    days: IDL.Vec(DayRow),
    devices: IDL.Vec(Row),
    events: IDL.Vec(EventRow),
    exitPages: IDL.Vec(PageRow),
    firstDay: IDL.Opt(IDL.Nat),
    from: IDL.Nat,
    hours: IDL.Vec(HourRow),
    languages: IDL.Vec(Row),
    oses: IDL.Vec(Row),
    pages: IDL.Vec(PageRow),
    partial: IDL.Bool,
    paths: IDL.Vec(Row),
    referrers: IDL.Vec(Row),
    refs: IDL.Vec(Row),
    site: IDL.Text,
    timeZones: IDL.Vec(Row),
    countries: IDL.Vec(Row),
    to: IDL.Nat,
    total: Count,
    utmCampaigns: IDL.Vec(Row),
    utmMediums: IDL.Vec(Row),
    utmSources: IDL.Vec(Row),
  });
  const MinuteRow = IDL.Record({
    minute: IDL.Nat,
    views: IDL.Nat,
    visitors: IDL.Nat,
  });
  const Realtime = IDL.Record({ live: IDL.Nat, minutes: IDL.Vec(MinuteRow) });
  const ZoneOffset = IDL.Record({ from: IDL.Int, minutes: IDL.Int });
  const SiteTimeZone = IDL.Record({ zone: IDL.Text, offsets: IDL.Vec(ZoneOffset), setAt: IDL.Opt(IDL.Int) });
  const Resources = IDL.Record({
    cycles: IDL.Nat,
    memoryBytes: IDL.Nat,
    stableMemoryBytes: IDL.Nat,
    memoryLimitBytes: IDL.Opt(IDL.Nat),
    lowMemory: IDL.Opt(IDL.Bool),
  });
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
  const RawHitDay = IDL.Record({ day: IDL.Nat, full: IDL.Bool, rows: IDL.Nat });
  const Conversions = IDL.Record({
    firstDay: IDL.Opt(IDL.Nat),
    partial: IDL.Bool,
    visitors: IDL.Nat,
    goals: IDL.Vec(IDL.Record({ name: IDL.Text, conversions: IDL.Nat, visitors: IDL.Nat })),
  });
  const EventProps = IDL.Record({
    firstDay: IDL.Opt(IDL.Nat),
    partial: IDL.Bool,
    props: IDL.Vec(
      IDL.Record({
        name: IDL.Text,
        values: IDL.Vec(IDL.Record({ value: IDL.Text, count: IDL.Nat, visitors: IDL.Nat })),
      }),
    ),
  });
  const FunnelStats = IDL.Record({ firstDay: IDL.Opt(IDL.Nat), partial: IDL.Bool, visitors: IDL.Vec(IDL.Nat) });
  const InviteRole = IDL.Variant({ owner: IDL.Null, viewer: IDL.Text });
  const InviteInfo = IDL.Record({
    id: IDL.Nat,
    role: InviteRole,
    createdBy: IDL.Principal,
    createdAt: IDL.Int,
    expiresAt: IDL.Int,
  });
  const NewInvite = IDL.Record({ id: IDL.Nat, secret: IDL.Text, expiresAt: IDL.Int });
  const AcceptedInvite = IDL.Record({ role: InviteRole, used: IDL.Bool });
  const Result = (T) => IDL.Variant({ ok: T, err: IDL.Text });
  return IDL.Service({
    has_owner: IDL.Func([], [IDL.Bool], ["query"]),
    claim_owner: IDL.Func([IDL.Text], [Result(IDL.Null)], []),
    print_setup_code: IDL.Func([], [Result(IDL.Null)], []),
    create_invite: IDL.Func([InviteRole], [Result(NewInvite)], []),
    list_invites: IDL.Func([], [Result(IDL.Vec(InviteInfo))], ["query"]),
    revoke_invite: IDL.Func([IDL.Nat], [Result(IDL.Null)], []),
    accept_invite: IDL.Func([IDL.Text], [Result(AcceptedInvite)], []),
    add_owner: IDL.Func([IDL.Principal], [Result(IDL.Null)], []),
    add_viewer: IDL.Func([IDL.Text, IDL.Principal], [Result(IDL.Null)], []),
    add_site: IDL.Func([IDL.Text, IDL.Vec(IDL.Text)], [Result(IDL.Null)], []),
    delete_site_data: IDL.Func([IDL.Text], [Result(IDL.Null)], []),
    get_owners: IDL.Func([], [Result(IDL.Vec(IDL.Principal))], ["query"]),
    health: IDL.Func([], [IDL.Text], ["query"]),
    get_api_doc: IDL.Func([], [IDL.Text], ["query"]),
    version: IDL.Func([], [IDL.Text], ["query"]),
    hourly: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat], [Result(IDL.Vec(HourRow))], ["query"]),
    http_request: IDL.Func([HttpRequest], [HttpResponse], ["query"]),
    http_request_update: IDL.Func([HttpUpdateRequest], [HttpResponse], []),
    list_funnels: IDL.Func([IDL.Text], [Result(IDL.Vec(Funnel))], ["query"]),
    list_goals: IDL.Func([IDL.Text], [Result(IDL.Vec(Goal))], ["query"]),
    list_public_sites: IDL.Func([], [IDL.Vec(IDL.Text)], ["query"]),
    list_sites: IDL.Func([], [Result(IDL.Vec(SiteInfo))], ["query"]),
    list_viewers: IDL.Func([IDL.Text], [Result(IDL.Vec(IDL.Principal))], ["query"]),
    live: IDL.Func([IDL.Text], [Result(IDL.Nat)], ["query"]),
    overview: IDL.Func([IDL.Nat, IDL.Nat], [Result(IDL.Vec(SiteHours))], ["query"]),
    raw_hit_days: IDL.Func([IDL.Text], [Result(IDL.Vec(RawHitDay))], ["query"]),
    realtime: IDL.Func([IDL.Text], [Result(Realtime)], ["query"]),
    remove_owner: IDL.Func([IDL.Principal], [Result(IDL.Null)], []),
    remove_site: IDL.Func([IDL.Text], [Result(IDL.Null)], []),
    set_funnels: IDL.Func([IDL.Text, IDL.Vec(Funnel)], [Result(IDL.Null)], []),
    set_goals: IDL.Func([IDL.Text, IDL.Vec(Goal)], [Result(IDL.Null)], []),
    set_path_patterns: IDL.Func([IDL.Text, IDL.Vec(IDL.Text)], [Result(IDL.Null)], []),
    remove_viewer: IDL.Func([IDL.Text, IDL.Principal], [Result(IDL.Null)], []),
    resources: IDL.Func([], [Result(Resources)], ["query"]),
    set_owners: IDL.Func([IDL.Vec(IDL.Principal)], [Result(IDL.Null)], []),
    set_site_public: IDL.Func([IDL.Text, IDL.Bool], [Result(IDL.Null)], []),
    set_site_time_zone: IDL.Func([IDL.Text, IDL.Text, IDL.Vec(ZoneOffset)], [Result(IDL.Null)], []),
    site_time_zone: IDL.Func([IDL.Text], [Result(SiteTimeZone)], ["query"]),
    stats: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat], [Result(Stats)], ["query"]),
    funnel: IDL.Func([IDL.Text, IDL.Text, IDL.Nat, IDL.Nat, IDL.Vec(Filter)], [Result(FunnelStats)], ["query"]),
    conversions: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat, IDL.Vec(Filter)], [Result(Conversions)], ["query"]),
    event_props: IDL.Func([IDL.Text, IDL.Nat, IDL.Nat, IDL.Text, IDL.Vec(Filter)], [Result(EventProps)], ["query"]),
    filtered_stats: IDL.Func(
      withRecut
        ? [IDL.Text, IDL.Nat, IDL.Nat, IDL.Vec(Filter), IDL.Opt(IDL.Bool)]
        : [IDL.Text, IDL.Nat, IDL.Nat, IDL.Vec(Filter)],
      [Result(FilteredStats)],
      ["query"],
    ),
  });
};

/** The sorted method names of the `service : { ... }` block of a .did file. */
export function didMethods(didPath = join(canisterDir, "analytics.did")) {
  const text = readFileSync(didPath, "utf8");
  const start = text.search(/^service\s*:/m);
  assert.ok(start >= 0, `no service block in ${didPath}`);
  const body = text.slice(text.indexOf("{", start) + 1);
  const names = [];
  for (const m of body.matchAll(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*\(/gm)) {
    names.push(m[1]);
  }
  return names.sort();
}

/**
 * Compiles canisterDir/src/main.mo to outFile with the flags `mops build` uses for the
 * `@dfinity/motoko` recipe of canister.yaml (-c --idl --stable-types and the public candid
 * metadata), with the moc of that directory.
 */
export async function buildWasm(canisterDir, outFile) {
  const opts = { cwd: canisterDir, maxBuffer: 64 * 1024 * 1024 };
  await run("mops", ["install"], opts);
  const { stdout: mocOut } = await run("mops", ["toolchain", "bin", "moc"], opts);
  const moc = mocOut.trim().split("\n").pop().trim();
  const { stdout: sources } = await run("mops", ["sources"], opts);
  mkdirSync(dirname(resolve(outFile)), { recursive: true });
  // compile to a private file and rename it, so test files running in parallel never read a half-written wasm
  const tmpFile = resolve(outFile).replace(/\.wasm$/, `.${process.pid}.wasm`);
  await run(
    moc,
    [
      "-c",
      "--idl",
      "--stable-types",
      "-o",
      tmpFile,
      "src/main.mo",
      ...sources.trim().split(/\s+/).filter(Boolean),
      "--public-metadata",
      "candid:service",
      "--public-metadata",
      "candid:args",
    ],
    opts,
  );
  renameSync(tmpFile, resolve(outFile));
  return outFile;
}

let head;
/**
 * The wasm of canister/ of this checkout: the file that CEA_HEAD_WASM names (scripts/ci/pocketic.sh
 * builds it once for all test files), or a new build to canister/pic/dist/head.wasm, once per process.
 */
export function headWasm() {
  head ??= process.env.CEA_HEAD_WASM
    ? Promise.resolve(process.env.CEA_HEAD_WASM)
    : buildWasm(canisterDir, join(distDir, "head.wasm"));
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
  controller: createIdentity("analytics-pic-controller"),
  owner: createIdentity("analytics-pic-owner"),
  stranger: createIdentity("analytics-pic-stranger"),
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

/** Runs the timers that are due (the timer that makes the setup code needs two rounds). */
export async function runTimers(pic) {
  for (let i = 0; i < 4; i++) await pic.tick();
}

/** The setup codes in the canister log, oldest first, as the controller reads them. */
export async function setupCodes(pic, canisterId) {
  const records = await pic.fetchCanisterLogs({ canisterId, sender: identities().controller.getPrincipal() });
  const codes = [];
  for (const r of records) {
    const m = new TextDecoder().decode(r.content).match(/^Setup code: ([0-9a-f-]+) /);
    if (m) codes.push(m[1]);
  }
  return codes;
}

/** Sends one beacon to /e?site=<site>; returns the HTTP status code. */
export async function beacon(actor, { site, origin, ip, userAgent, body, headers = [] }) {
  const res = await actor.http_request_update({
    method: "POST",
    url: `/e?site=${site}`,
    headers: [
      ["origin", origin],
      ["x-real-ip", ip],
      ["user-agent", userAgent],
      ["content-type", "text/plain"],
      ...headers,
    ],
    body: new TextEncoder().encode(body),
    certificate_version: [],
  });
  return Number(res.status_code);
}

/** The value of `{ ok }`; fails the test with the err text of `{ err }`. */
export function okOf(result) {
  if ("err" in result) assert.fail(`unexpected err: ${result.err}`);
  return result.ok;
}

/** The err text of `{ err }`; fails the test if the result is `{ ok }`. */
export function errOf(result) {
  assert.ok("err" in result, "expected err, got ok");
  return result.err;
}

/** Awaits a promise that must reject; returns the message text. */
export async function trapMessage(promise) {
  try {
    await promise;
  } catch (e) {
    return String(e?.message ?? e);
  }
  assert.fail("expected the call to trap, but it succeeded");
}
