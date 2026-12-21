// Access rules of every public method of the analytics canister (canister/src/main.mo).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Principal } from "@icp-sdk/core/principal";
import {
  beacon,
  didMethods,
  headWasm,
  identities,
  installCanister,
  startPic,
  trapMessage,
  okOf,
  errOf,
} from "./setup.mjs";

// The trap texts come from the shared fixture, parsed like tracker/test/contract.test.mjs parses beacons.mo.
const examples = [];
for (const line of readFileSync(new URL("../test/fixtures/errors.mo", import.meta.url), "utf8").split("\n")) {
  const m = line.match(/^\s*(\w+) = "([^"]*)";$/);
  if (!m) continue;
  if (m[1] === "title") examples.push({});
  if (examples.length) examples[examples.length - 1][m[1]] = m[2];
}
function trapText(title) {
  const e = examples.find((x) => x.title === title);
  if (!e) throw new Error(`no example titled ${title} in errors.mo`);
  return e.text;
}

// The version query returns the version field of tracker/package.json.
const packageVersion = execFileSync("node", ["-p", "require('./tracker/package.json').version"], {
  cwd: fileURLToPath(new URL("../..", import.meta.url)),
  encoding: "utf8",
}).trim();

// The admin calls that `inspect` guards: a caller that is neither an owner nor a controller is
// rejected before the call runs, with the notAnOwner text in the reject message.
const GUARDED = new Set([
  "add_owner",
  "remove_owner",
  "set_owners",
  "add_site",
  "remove_site",
  "set_site_public",
  "set_path_patterns",
  "set_goals",
  "set_funnels",
  "set_site_time_zone",
  "delete_site_data",
  "add_viewer",
  "remove_viewer",
  "create_invite",
  "revoke_invite",
]);

const PRIVATE = "private-site";
const PUBLIC = "public-site";
const UNKNOWN = "no-such-site";
const FUNNEL_F = { name: "F", steps: [{ path: "/" }, { event: "buy" }] };
const CALLERS = ["controller", "owner", "stranger", "anonymous"];
const ids = identities();
// the target of add_owner/remove_owner: a fixed principal that is neither the controller nor an owner at the start
const extra = Principal.fromUint8Array(new Uint8Array([42, 42, 42]));

let pic;
let actor;
let day;
let hour;
let ownerList; // the owners as the test starts, so set_owners can write them back

// What a caller gets: 'ok' or the denial text (err or trap). Read methods answer per site.
const OK = "ok";
const readRule = {
  owner: { [PRIVATE]: OK, [PUBLIC]: OK, [UNKNOWN]: trapText("notAuthorized") },
  other: { [PRIVATE]: trapText("notAuthorized"), [PUBLIC]: OK, [UNKNOWN]: trapText("notAuthorized") },
};
const siteRead = {
  controller: readRule.other,
  owner: readRule.owner,
  stranger: readRule.other,
  anonymous: readRule.other,
};
const all = { controller: OK, owner: OK, stranger: OK, anonymous: OK };
const denyAll = (msg) => ({ controller: msg, owner: msg, stranger: msg, anonymous: msg });
const ownerOnly = (msg) => ({ controller: msg, owner: OK, stranger: msg, anonymous: msg });
const ownerOrController = (msg) => ({ controller: OK, owner: OK, stranger: msg, anonymous: msg });

// One entry per method: the rule of each caller, how to call it and (for methods that change
// state) how to put the state back after an allowed call.
const rules = {
  health: { rule: all, call: (a) => a.health() },
  version: {
    rule: all,
    call: (a) => a.version(),
    check: (r) => assert.equal(r, packageVersion),
  },
  get_api_doc: {
    rule: all,
    call: (a) => a.get_api_doc(),
    check: (r) => {
      for (const part of ["86400000", "3600000", "filtered_stats", "not authorized"]) assert.ok(r.includes(part), part);
      assert.ok(new TextEncoder().encode(r).length <= 6000);
    },
  },
  // Owners only, controllers included: inspect traps every other caller, so no case expects an err.
  resources: { result: true, rule: ownerOnly(trapText("notAnOwner")), call: (a) => a.resources() },
  add_viewer: {
    result: true,
    rule: ownerOnly(trapText("notAnOwner")),
    call: (a) => a.add_viewer(PRIVATE, extra),
    restore: () => asCaller("owner").remove_viewer(PRIVATE, extra),
  },
  remove_viewer: {
    result: true,
    rule: ownerOnly(trapText("notAnOwner")),
    call: (a) => a.remove_viewer(PRIVATE, extra),
  },
  list_viewers: { result: true, rule: ownerOnly(trapText("notAnOwner")), call: (a) => a.list_viewers(PRIVATE) },
  http_request: {
    rule: all,
    call: (a) => a.http_request({ method: "GET", url: "/", headers: [], body: [], certificate_version: [] }),
  },
  http_request_update: {
    rule: all,
    only: ["anonymous"], // the beacon endpoint takes any caller; checked once, as anonymous
    call: (a) =>
      beacon(a, {
        site: PUBLIC,
        origin: "https://public.example",
        ip: "203.0.113.20",
        userAgent: "Mozilla/5.0 (X11; Linux x86_64) Chrome/120.0 Safari/537.36",
        body: "n=pageview&p=%2Fdocs",
      }),
    check: (r) => assert.equal(r, 204),
  },
  list_public_sites: {
    rule: all,
    call: (a) => a.list_public_sites(),
    check: (r) => assert.deepEqual(r, [PUBLIC]),
  },
  get_owners: {
    result: true,
    rule: { controller: OK, owner: OK, stranger: trapText("notAuthorized"), anonymous: trapText("notAuthorized") },
    call: (a) => a.get_owners(),
  },
  set_owners: {
    result: true,
    rule: {
      controller: OK,
      owner: trapText("onlyController"),
      stranger: trapText("notAnOwner"),
      anonymous: trapText("notAnOwner"),
    },
    call: (a) => a.set_owners(ownerList),
  },
  add_owner: {
    result: true,
    rule: ownerOrController(trapText("notAnOwner")),
    call: (a) => a.add_owner(extra),
    restore: () => asCaller("controller").remove_owner(extra),
  },
  remove_owner: {
    result: true,
    rule: ownerOrController(trapText("notAnOwner")),
    call: (a) => a.remove_owner(extra),
    // extra is an owner before every call, so a missing guard would remove it
    prepare: async () => okOf(await asCaller("controller").add_owner(extra)),
    restore: () => asCaller("controller").remove_owner(extra),
  },
  has_owner: { rule: all, call: (a) => a.has_owner(), check: (r) => assert.equal(r, true) },
  // The canister has an owner, so inspect refuses each caller: the setup code flow is closed.
  claim_owner: {
    result: true,
    rejects: true,
    rule: denyAll(trapText("invalidSetupCode")),
    call: (a) => a.claim_owner("0000-0000-0000-0000-0000-0000-0000-0000"),
  },
  print_setup_code: {
    result: true,
    rejects: true,
    rule: denyAll(trapText("invalidSetupCode")),
    call: (a) => a.print_setup_code(),
  },
  create_invite: {
    result: true,
    rule: ownerOnly(trapText("notAnOwner")),
    call: (a) => a.create_invite({ owner: null }),
    restore: async () => {
      const a = asCaller("owner");
      for (const i of okOf(await a.list_invites())) okOf(await a.revoke_invite(i.id));
    },
  },
  list_invites: { result: true, rule: ownerOnly(trapText("notAnOwner")), call: (a) => a.list_invites() },
  revoke_invite: { result: true, rule: ownerOnly(trapText("notAnOwner")), call: (a) => a.revoke_invite(1n) },
  // No invite is open, so inspect refuses each caller.
  accept_invite: {
    result: true,
    rejects: true,
    rule: denyAll(trapText("invalidInvite")),
    call: (a) => a.accept_invite("00000000000000000000000000000000"),
  },
  raw_hit_days: { result: true, rule: ownerOnly(trapText("notAnOwner")), call: (a) => a.raw_hit_days(PRIVATE) },
  add_site: {
    result: true,
    rule: ownerOnly(trapText("notAnOwner")),
    call: (a) => a.add_site("scratch-site", ["https://scratch.example"]),
    restore: () => asCaller("owner").remove_site("scratch-site"),
  },
  set_site_public: {
    result: true,
    rule: ownerOnly(trapText("notAnOwner")),
    call: (a) => a.set_site_public(PRIVATE, true),
    restore: () => asCaller("owner").set_site_public(PRIVATE, false),
  },
  set_path_patterns: {
    result: true,
    rule: ownerOnly(trapText("notAnOwner")),
    call: (a) => a.set_path_patterns(PRIVATE, ["/a/:id"]),
    restore: () => asCaller("owner").set_path_patterns(PRIVATE, []),
  },
  set_goals: {
    result: true,
    rule: ownerOnly(trapText("notAnOwner")),
    call: (a) => a.set_goals(PRIVATE, [{ name: "Signup", kind: { event: "signup" }, currency: [] }]),
    restore: () => asCaller("owner").set_goals(PRIVATE, []),
  },
  list_goals: { result: true, site: siteRead, call: (a, s) => a.list_goals(s) },
  set_funnels: {
    result: true,
    rule: ownerOnly(trapText("notAnOwner")),
    call: (a) => a.set_funnels(PRIVATE, [{ name: "Buy", steps: [{ path: "/pricing" }, { event: "buy" }] }]),
    restore: () => asCaller("owner").set_funnels(PRIVATE, [FUNNEL_F]),
  },
  list_funnels: { result: true, site: siteRead, call: (a, s) => a.list_funnels(s) },
  set_site_time_zone: {
    result: true,
    rule: ownerOnly(trapText("notAnOwner")),
    call: (a) => a.set_site_time_zone(PRIVATE, "Europe/Zurich", [{ from: 0n, minutes: 60n }]),
  },
  site_time_zone: {
    result: true,
    site: siteRead,
    call: (a, s) => a.site_time_zone(s),
  },
  delete_site_data: {
    result: true,
    rule: ownerOnly(trapText("notAnOwner")),
    call: (a) => a.delete_site_data(PRIVATE),
    after: async () => {
      // the data is gone: put one page view back
      await sendView(PRIVATE, "https://private.example", "203.0.113.50");
    },
  },
  remove_site: {
    result: true,
    rule: ownerOnly(trapText("notAnOwner")),
    call: (a) => a.remove_site("scratch-site"),
    prepare: async () => okOf(await asCaller("owner").add_site("scratch-site", ["https://scratch.example"])),
    restore: () => asCaller("owner").remove_site("scratch-site"),
  },
  list_sites: { result: true, rule: ownerOnly(trapText("notAnOwner")), call: (a) => a.list_sites() },
  stats: {
    result: true,
    site: siteRead,
    call: (a, s) => a.stats(s, day - 1n, day + 1n),
  },
  filtered_stats: { result: true, site: siteRead, call: (a, s) => a.filtered_stats(s, day - 1n, day + 1n, []) },
  funnel: { result: true, site: siteRead, call: (a, s) => a.funnel(s, "F", day - 1n, day + 1n, []) },
  conversions: { result: true, site: siteRead, call: (a, s) => a.conversions(s, day - 1n, day + 1n, []) },
  event_props: { result: true, site: siteRead, call: (a, s) => a.event_props(s, day - 1n, day + 1n, "buy", []) },
  hourly: {
    result: true,
    site: siteRead,
    call: (a, s) => a.hourly(s, hour - 1n, hour + 1n),
  },
  live: { result: true, site: siteRead, call: (a, s) => a.live(s) },
  realtime: { result: true, site: siteRead, call: (a, s) => a.realtime(s) },
  overview: {
    result: true,
    rule: all, // never traps for access; the answer depends on the caller
    call: (a) => a.overview(hour - 1n, hour + 1n),
    check: (r, who) => assert.deepEqual(r.map((s) => s.site).sort(), who === "owner" ? [PRIVATE, PUBLIC] : [PUBLIC]),
  },
};

function asCaller(name) {
  actor.setIdentity(ids[name]);
  return actor;
}
async function sendView(site, origin, ip) {
  asCaller("anonymous");
  const status = await beacon(actor, {
    site,
    origin,
    ip,
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
    body: "n=pageview&p=%2F",
  });
  assert.equal(status, 204);
}
async function snapshot() {
  const a = asCaller("owner");
  const views = {};
  for (const s of [PRIVATE, PUBLIC]) views[s] = okOf(await a.stats(s, day - 1n, day + 1n)).total.views;
  return { owners: okOf(await a.get_owners()), sites: okOf(await a.list_sites()), views };
}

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

before(async () => {
  pic = await startPic();
  ({ actor } = await installCanister(pic, await headWasm()));
  const ms = BigInt(await pic.getTime());
  day = ms / 86_400_000n;
  hour = ms / 3_600_000n;

  asCaller("controller");
  okOf(await actor.add_owner(ids.owner.getPrincipal()));
  asCaller("owner");
  okOf(await actor.add_site(PRIVATE, ["https://private.example"]));
  okOf(await actor.add_site(PUBLIC, ["https://public.example"]));
  okOf(await actor.set_site_public(PUBLIC, true));
  for (const s of [PRIVATE, PUBLIC]) {
    okOf(await actor.set_funnels(s, [FUNNEL_F]));
  }
  await sendView(PRIVATE, "https://private.example", "203.0.113.10");
  await sendView(PUBLIC, "https://public.example", "203.0.113.11");
  ownerList = okOf(await asCaller("owner").get_owners());
});
after(async () => {
  await pic?.tearDown();
});

test("every method of analytics.did has an access rule, and no rule is left over", () => {
  const methods = didMethods();
  const keys = Object.keys(rules).sort();
  const missing = methods.filter((m) => !keys.includes(m));
  const extraKeys = keys.filter((k) => !methods.includes(k));
  assert.deepEqual(missing, [], `methods without an access rule: ${missing.join(", ")}`);
  assert.deepEqual(extraKeys, [], `rules of methods not in analytics.did: ${extraKeys.join(", ")}`);
});

// Runs one case: the caller either gets a result or is denied with `expected`: an `err` for
// the methods that return a Result, a trap for the others.
function addCase(name, method, who, site, expected, def) {
  test(name, async () => {
    if (def.prepare) await def.prepare();
    try {
      if (expected === OK) {
        let result = await def.call(asCaller(who), site);
        if (def.result) result = okOf(result);
        def.check?.(result, who, site);
      } else {
        const before = await snapshot();
        // a Result method answers with err, unless inspect rejects the call (guarded method, caller
        // that is neither an owner nor a controller; or a method with `rejects`)
        const rejected =
          def.rejects || !def.result || (GUARDED.has(method) && (who === "stranger" || who === "anonymous"));
        if (GUARDED.has(method) && (who === "stranger" || who === "anonymous")) {
          assert.equal(expected, trapText("notAnOwner"), `${method} as ${who} must expect the notAnOwner text`);
        }
        const msg = rejected
          ? await trapMessage(Promise.resolve(def.call(asCaller(who), site)))
          : errOf(await def.call(asCaller(who), site));
        assert.ok(msg.includes(expected), `${method} as ${who}: expected "${expected}" in: ${msg}`);
        assert.deepEqual(await snapshot(), before, `${method} as ${who} changed the state`);
      }
    } finally {
      if (def.restore) await def.restore().catch(() => {});
    }
    if (expected === OK && def.after) await def.after();
  });
}

for (const [method, def] of Object.entries(rules)) {
  if (def.rule) {
    for (const who of def.only ?? CALLERS) {
      addCase(`${method} as ${who}`, method, who, undefined, def.rule[who], def);
    }
  } else {
    for (const who of CALLERS) {
      for (const site of [PRIVATE, PUBLIC, UNKNOWN]) {
        addCase(`${method} as ${who} on ${site}`, method, who, site, def.site[who][site], def);
      }
    }
  }
}

for (const m of ["stats", "hourly", "filtered_stats", "conversions", "event_props"]) {
  for (const who of ["controller", "stranger", "anonymous"]) {
    test(`${m} as ${who} on ${PRIVATE} with from > to is "not authorized", not "invalid range"`, async () => {
      const a = asCaller(who);
      const p =
        m === "stats"
          ? a.stats(PRIVATE, day + 1n, day - 1n)
          : m === "hourly"
            ? a.hourly(PRIVATE, hour + 1n, hour - 1n)
            : m === "event_props"
              ? a.event_props(PRIVATE, day + 1n, day - 1n, "buy", [])
              : m === "conversions"
                ? a.conversions(PRIVATE, day + 1n, day - 1n, [])
                : a.filtered_stats(PRIVATE, day + 1n, day - 1n, []);
      const msg = errOf(await p);
      assert.ok(msg.includes(trapText("notAuthorized")), msg);
      assert.ok(!msg.includes(trapText("invalidRange")), msg);
    });
  }
}

test(`stats as stranger on ${PRIVATE} follows set_site_public true and false`, async () => {
  try {
    okOf(await asCaller("owner").set_site_public(PRIVATE, true));
    const r = okOf(await asCaller("stranger").stats(PRIVATE, day - 1n, day + 1n));
    assert.equal(r.total.views >= 1n, true);
    okOf(await asCaller("owner").set_site_public(PRIVATE, false));
    const msg = errOf(await asCaller("stranger").stats(PRIVATE, day - 1n, day + 1n));
    assert.ok(msg.includes(trapText("notAuthorized")), msg);
  } finally {
    okOf(await asCaller("owner").set_site_public(PRIVATE, false));
  }
});

test("set_site_public as owner on an unknown site returns err with the unknown site text", async () => {
  const before = await snapshot();
  const msg = errOf(await asCaller("owner").set_site_public(UNKNOWN, true));
  assert.ok(msg.includes(trapText("unknownSite")), msg);
  assert.deepEqual(await snapshot(), before);
});

test("from > to as owner returns err with the invalid range text", async () => {
  const a = asCaller("owner");
  const calls = {
    stats: () => a.stats(PUBLIC, day + 1n, day - 1n),
    filtered_stats: () => a.filtered_stats(PUBLIC, day + 1n, day - 1n, []),
    conversions: () => a.conversions(PUBLIC, day + 1n, day - 1n, []),
    event_props: () => a.event_props(PUBLIC, day + 1n, day - 1n, "buy", []),
    hourly: () => a.hourly(PUBLIC, hour + 1n, hour - 1n),
    overview: () => a.overview(hour + 1n, hour - 1n),
  };
  for (const [m, call] of Object.entries(calls)) {
    const msg = errOf(await call());
    assert.ok(msg.includes(trapText("invalidRange")), `${m}: ${msg}`);
  }
});

test("every method named in the errors fixture is a method of analytics.did", () => {
  const methods = didMethods();
  for (const e of examples) {
    for (const m of e.methods.split(",")) assert.ok(methods.includes(m), `${e.title}: ${m} is not in analytics.did`);
  }
});

test("the fixture methods of notAuthorized, onlyController and notAnOwner have a rule that expects the text", () => {
  for (const title of ["notAuthorized", "onlyController", "notAnOwner"]) {
    const text = trapText(title);
    const e = examples.find((x) => x.title === title);
    for (const m of e.methods.split(",")) {
      const def = rules[m];
      assert.ok(def, `${title}: no rule for ${m}`);
      const expected = def.rule
        ? Object.values(def.rule)
        : Object.values(def.site).flatMap((bySite) => Object.values(bySite));
      assert.ok(expected.includes(text), `${title}: no caller of ${m} expects "${text}"`);
    }
  }
});
