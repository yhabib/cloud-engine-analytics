// Funnels: set by an owner, listed in order, validated, dropped by remove_site, kept over an upgrade.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import {
  headWasm,
  identities,
  idlFactory,
  installCanister,
  startPic,
  errOf,
  trapMessage,
  upgradeCanister,
  okOf,
} from "./setup.mjs";

const SITE = "funnels-site";
const ORIGIN = "https://funnels.example";

const FUNNELS = [
  { name: "Signup", steps: [{ path: "/" }, { path: "/pricing" }, { event: "signup" }] },
  { name: "Docs", steps: [{ path: "/docs/*" }, { event: "copy" }] },
];

const steps = (n) => Array.from({ length: n }, (_, i) => ({ event: `e${i}` }));

let pic;
let actor;
let canisterId;
let wasm;

before(async () => {
  wasm = await headWasm();
  pic = await startPic();
  ({ actor, canisterId } = await installCanister(pic, wasm));
  const { controller, owner } = identities();
  actor.setIdentity(controller);
  okOf(await actor.add_owner(owner.getPrincipal()));
  actor.setIdentity(owner);
  okOf(await actor.add_site(SITE, [ORIGIN]));
});

after(async () => {
  await pic?.tearDown();
});

const funnels = async (a = actor) => okOf(await a.list_funnels(SITE));

test("a site starts without funnels", async () => {
  assert.deepEqual(await funnels(), []);
});

test("an owner sets funnels and reads them back in order", async () => {
  okOf(await actor.set_funnels(SITE, FUNNELS));
  assert.deepEqual(await funnels(), FUNNELS);
});

test("invalid lists give their text and keep the old list", async () => {
  const bad = (f) => errOf(f);
  assert.equal(
    bad(
      await actor.set_funnels(
        SITE,
        Array.from({ length: 11 }, (_, i) => ({ name: `f${i}`, steps: steps(2) })),
      ),
    ),
    "too many funnels",
  );
  assert.equal(bad(await actor.set_funnels(SITE, [{ name: "", steps: steps(2) }])), "invalid funnel name: ");
  assert.equal(
    bad(
      await actor.set_funnels(SITE, [
        { name: "a", steps: steps(2) },
        { name: "a", steps: steps(3) },
      ]),
    ),
    "duplicate funnel name: a",
  );
  assert.equal(bad(await actor.set_funnels(SITE, [{ name: "a", steps: steps(1) }])), "invalid funnel steps: a");
  assert.equal(bad(await actor.set_funnels(SITE, [{ name: "a", steps: steps(9) }])), "invalid funnel steps: a");
  assert.deepEqual(await funnels(), FUNNELS);
});

test("an unknown site and a caller that is not an owner", async () => {
  assert.equal(errOf(await actor.set_funnels("nope", [])), "unknown site");
  actor.setIdentity(identities().anonymous);
  assert.match(await trapMessage(actor.set_funnels(SITE, [])), /not an owner/);
  actor.setIdentity(identities().owner);
});

test("funnels survive an upgrade; remove_site deletes them", async () => {
  await upgradeCanister(pic, canisterId, wasm);
  const upgraded = pic.createActor({ idlFactory, canisterId });
  upgraded.setIdentity(identities().owner);
  assert.deepEqual(await funnels(upgraded), FUNNELS);

  okOf(await upgraded.remove_site(SITE));
  okOf(await upgraded.add_site(SITE, [ORIGIN]));
  assert.deepEqual(await funnels(upgraded), []);
});

test("delete_site_data and add_site keep the funnels; an empty list clears them", async () => {
  okOf(await actor.set_funnels(SITE, FUNNELS));
  okOf(await actor.delete_site_data(SITE));
  okOf(await actor.add_site(SITE, [ORIGIN]));
  assert.deepEqual(await funnels(), FUNNELS);
  okOf(await actor.set_funnels(SITE, []));
  assert.deepEqual(await funnels(), []);
});
