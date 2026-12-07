import { after, before, test } from "node:test";
import { IDL } from "@icp-sdk/core/candid";
import assert from "node:assert/strict";
import {
  idlFactory,
  didMethods,
  headWasm,
  startPic,
  identities,
  installCanister,
  upgradeCanister,
  SELF_UPGRADE,
  beacon,
  okOf,
} from "./setup.mjs";

test("idlFactory has the methods of analytics.did", () => {
  const methods = idlFactory({ IDL })
    ._fields.map(([name]) => name)
    .sort();
  assert.deepEqual(methods, didMethods());
});

let pic;
before(async () => {
  pic = await startPic();
});
after(async () => {
  await pic?.tearDown();
});

test("install, add a site, count a page view, upgrade", async () => {
  const { controller, owner, anonymous } = identities();
  const wasm = await headWasm();
  const { actor, canisterId } = await installCanister(pic, wasm);

  assert.equal(typeof (await actor.health()), "string");
  actor.setIdentity(anonymous);
  assert.deepEqual(await actor.list_public_sites(), []);

  actor.setIdentity(controller);
  okOf(await actor.add_owner(owner.getPrincipal()));
  actor.setIdentity(owner);
  okOf(await actor.add_site("demo", ["https://demo.example"]));
  const status = await beacon(actor, {
    site: "demo",
    origin: "https://demo.example",
    ip: "203.0.113.7",
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
    body: "n=pageview&p=%2F",
  });
  assert.equal(status, 204);

  const owners = okOf(await actor.get_owners());
  const sites = okOf(await actor.list_sites());
  // The migration build cannot upgrade to itself (M0263), see SELF_UPGRADE.
  if (SELF_UPGRADE) await upgradeCanister(pic, canisterId, wasm);
  assert.deepEqual(okOf(await actor.get_owners()), owners);
  assert.deepEqual(okOf(await actor.list_sites()), sites);
  assert.equal(sites.length, 1);
});
