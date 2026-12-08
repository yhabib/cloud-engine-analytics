// Goals: set by an owner, listed in order, validated, dropped by remove_site, kept over an upgrade.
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

const SITE = "goals-site";
const ORIGIN = "https://goals.example";

const GOALS = [
  { name: "Signup", kind: { event: "signup" }, currency: [] },
  { name: "Docs", kind: { path: "/docs/*" }, currency: [] },
  { name: "Purchase", kind: { event: "purchase" }, currency: ["EUR"] },
];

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

const goals = async (a = actor) => okOf(await a.list_goals(SITE));

test("a site starts without goals", async () => {
  assert.deepEqual(await goals(), []);
});

test("an owner sets goals and reads them back in order", async () => {
  okOf(await actor.set_goals(SITE, GOALS));
  assert.deepEqual(await goals(), GOALS);
});

test("invalid lists give their text and keep the old list", async () => {
  const bad = (g) => errOf(g);
  assert.equal(
    bad(
      await actor.set_goals(
        SITE,
        Array.from({ length: 21 }, (_, i) => ({ name: `g${i}`, kind: { event: "e" }, currency: [] })),
      ),
    ),
    "too many goals",
  );
  assert.equal(
    bad(await actor.set_goals(SITE, [{ name: "", kind: { event: "e" }, currency: [] }])),
    "invalid goal name: ",
  );
  assert.equal(
    bad(
      await actor.set_goals(SITE, [
        { name: "a", kind: { event: "e" }, currency: [] },
        { name: "a", kind: { path: "/" }, currency: [] },
      ]),
    ),
    "duplicate goal name: a",
  );
  assert.equal(
    bad(await actor.set_goals(SITE, [{ name: "a", kind: { event: "e" }, currency: ["usd"] }])),
    "invalid goal currency: usd",
  );
  assert.deepEqual(await goals(), GOALS);
});

test("an unknown site and a caller that is not an owner", async () => {
  assert.equal(errOf(await actor.set_goals("nope", [])), "unknown site");
  actor.setIdentity(identities().anonymous);
  assert.match(await trapMessage(actor.set_goals(SITE, [])), /not an owner/);
  actor.setIdentity(identities().owner);
});

test("goals survive an upgrade; remove_site deletes them", async () => {
  await upgradeCanister(pic, canisterId, wasm);
  const upgraded = pic.createActor({ idlFactory, canisterId });
  upgraded.setIdentity(identities().owner);
  assert.deepEqual(await goals(upgraded), GOALS);

  okOf(await upgraded.remove_site(SITE));
  okOf(await upgraded.add_site(SITE, [ORIGIN]));
  assert.deepEqual(await goals(upgraded), []);
});
