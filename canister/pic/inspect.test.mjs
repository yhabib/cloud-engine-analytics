// `inspect` rejects the admin update calls of a caller that is neither an owner nor a controller.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { Principal } from "@icp-sdk/core/principal";
import { beacon, headWasm, identities, installCanister, startPic, trapMessage, okOf, errOf } from "./setup.mjs";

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

const SITE = "inspect-site";
const ORIGIN = "https://inspect.example";
const ids = identities();
const extra = Principal.fromUint8Array(new Uint8Array([42, 42, 43]));
const viewer = Principal.fromUint8Array(new Uint8Array([42, 42, 44]));

let pic;
let actor;

const asCaller = (name) => {
  actor.setIdentity(ids[name]);
  return actor;
};

// controllerErr: the method body answers with an err for a controller that is not an owner, which
// is the method's own answer and not a rejection by inspect.
const guarded = {
  add_owner: { call: (a) => a.add_owner(extra) },
  remove_owner: { call: (a) => a.remove_owner(extra) },
  set_owners: { call: async (a) => a.set_owners([ids.owner.getPrincipal()]) },
  add_site: { call: (a) => a.add_site("other-site", ["https://other.example"]) },
  remove_site: { call: (a) => a.remove_site("other-site") },
  set_site_public: { call: (a) => a.set_site_public(SITE, true) },
  set_path_patterns: { call: (a) => a.set_path_patterns(SITE, ["/a/:id"]), controllerErr: true },
  set_funnels: { call: (a) => a.set_funnels(SITE, []), controllerErr: true },
  set_site_time_zone: {
    call: (a) => a.set_site_time_zone(SITE, "Europe/Zurich", [{ from: 0n, minutes: 60n }]),
    controllerErr: true,
  },
  delete_site_data: { call: (a) => a.delete_site_data(SITE) },
  add_viewer: { call: (a) => a.add_viewer(SITE, viewer), controllerErr: true },
  remove_viewer: { call: (a) => a.remove_viewer(SITE, viewer), controllerErr: true },
  create_invite: { call: (a) => a.create_invite({ viewer: SITE }), controllerErr: true },
  revoke_invite: { call: (a) => a.revoke_invite(1n), controllerErr: true },
};

async function snapshot() {
  const a = asCaller("owner");
  return {
    owners: okOf(await a.get_owners()).map(String),
    sites: okOf(await a.list_sites()),
    viewers: okOf(await a.list_viewers(SITE)).map(String),
    invites: okOf(await a.list_invites()).map((i) => i.id),
  };
}

before(async () => {
  pic = await startPic();
  ({ actor } = await installCanister(pic, await headWasm()));
  asCaller("controller");
  okOf(await actor.add_owner(ids.owner.getPrincipal()));
  asCaller("owner");
  okOf(await actor.add_site(SITE, [ORIGIN]));
});
after(async () => {
  await pic?.tearDown();
});

for (const [method, def] of Object.entries(guarded)) {
  for (const who of ["stranger", "anonymous"]) {
    test(`${method} as ${who} is rejected by inspect and changes nothing`, async () => {
      const before = await snapshot();
      const msg = await trapMessage(Promise.resolve(def.call(asCaller(who))));
      assert.ok(msg.includes("not an owner"), `${method} as ${who}: ${msg}`);
      assert.deepEqual(await snapshot(), before);
    });
  }
}

for (const [method, def] of Object.entries(guarded)) {
  test(`${method} as owner passes inspect`, async () => {
    await def.call(asCaller("owner"));
  });
  test(`${method} as controller passes inspect`, async () => {
    const result = await def.call(asCaller("controller"));
    if (def.controllerErr) {
      // the method's own err, after inspect let the call in
      assert.ok(errOf(result).includes("not an owner"));
    }
  });
}

test("a beacon sent as anonymous through http_request_update is accepted", async () => {
  asCaller("owner");
  const status = await beacon(asCaller("anonymous"), {
    site: SITE,
    origin: ORIGIN,
    ip: "203.0.113.77",
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
    body: "n=pageview&p=%2F",
  });
  assert.equal(status, 204);
});

test("the queries still answer for anonymous", async () => {
  const a = asCaller("anonymous");
  assert.equal(await a.health(), "ok");
  assert.ok((await a.version()).length > 0);
  assert.ok(Array.isArray(await a.list_public_sites()));
});
