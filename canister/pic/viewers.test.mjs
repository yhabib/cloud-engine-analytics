import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createIdentity } from "@dfinity/pic";
import {
  headWasm,
  startPic,
  identities,
  installCanister,
  upgradeCanister,
  beacon,
  trapMessage,
  okOf,
  errOf,
} from "./setup.mjs";

const viewer = createIdentity("analytics-pic-viewer");
const viewer2 = createIdentity("analytics-pic-viewer-2");
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const NOW_DAY = () => Math.floor(Date.now() / 86_400_000);

let pic;
before(async () => {
  pic = await startPic();
});
after(async () => {
  await pic?.tearDown();
});

/** A fresh canister with owner, private sites 'a' and 'b', one page view each. */
async function setup() {
  const { controller, owner } = identities();
  const wasm = await headWasm();
  const { actor, canisterId } = await installCanister(pic, wasm);
  actor.setIdentity(controller);
  okOf(await actor.add_owner(owner.getPrincipal()));
  actor.setIdentity(owner);
  for (const [i, site] of ["a", "b"].entries()) {
    okOf(await actor.add_site(site, [`https://${site}.example`]));
    const status = await beacon(actor, {
      site,
      origin: `https://${site}.example`,
      ip: `203.0.113.${i + 1}`,
      userAgent: UA,
      body: "n=pageview&p=%2F",
    });
    assert.equal(status, 204);
  }
  return { actor, canisterId, wasm };
}

const as = (actor, identity) => {
  actor.setIdentity(identity);
  return actor;
};
const hours = () => {
  const h = Math.floor(Date.now() / 3_600_000);
  return [h - 24, h + 1].map(BigInt);
};
const readAll = (actor, site) => {
  const d = NOW_DAY();
  const [fh, th] = hours();
  return [
    () => actor.stats(site, BigInt(d - 1), BigInt(d + 1)),
    () => actor.hourly(site, fh, th),
    () => actor.live(site),
    () => actor.realtime(site),
  ];
};
const allowed = async (actor, site) => (await Promise.all(readAll(actor, site).map((call) => call()))).map(okOf);
const denied = async (actor, site) => {
  for (const call of readAll(actor, site)) assert.match(errOf(await call()), /not authorized/);
};

test("a viewer reads its site only, and overview lists it", async () => {
  const { actor } = await setup();
  const { owner } = identities();
  okOf(await as(actor, owner).add_viewer("a", viewer.getPrincipal()));
  as(actor, viewer);
  await allowed(actor, "a");
  const [fh, th] = hours();
  const ov = okOf(await actor.overview(fh, th));
  assert.deepEqual(
    ov.map((o) => o.site),
    ["a"],
  );
  await denied(actor, "b");
});

test("a viewer cannot change anything; non-owners cannot manage viewers", async () => {
  const { actor } = await setup();
  const { owner, stranger } = identities();
  okOf(await as(actor, owner).add_viewer("a", viewer.getPrincipal()));
  for (const who of [viewer, stranger]) {
    as(actor, who);
    // inspect rejects the update calls of a caller that is neither an owner nor a controller
    for (const call of [
      () => actor.add_viewer("a", viewer2.getPrincipal()),
      () => actor.remove_viewer("a", viewer.getPrincipal()),
    ]) {
      assert.match(await trapMessage(call()), /not an owner/);
    }
    assert.match(errOf(await actor.list_viewers("a")), /not an owner/);
  }
  as(actor, viewer);
  assert.match(errOf(await actor.list_sites()), /not an owner/);
  // inspect rejects the admin update calls of a caller that is neither an owner nor a controller
  for (const call of [
    () => actor.set_site_public("a", true),
    () => actor.add_site("c", ["https://c.example"]),
    () => actor.remove_site("a"),
    () => actor.delete_site_data("a"),
  ]) {
    assert.match(await trapMessage(call()), /not an owner/);
  }
});

test("list_viewers keeps the order added, without duplicates", async () => {
  const { actor } = await setup();
  const { owner } = identities();
  as(actor, owner);
  okOf(await actor.add_viewer("a", viewer.getPrincipal()));
  okOf(await actor.add_viewer("a", viewer2.getPrincipal()));
  okOf(await actor.add_viewer("a", viewer.getPrincipal()));
  const text = (ps) => ps.map((p) => p.toText());
  assert.deepEqual(text(okOf(await actor.list_viewers("a"))), [
    viewer.getPrincipal().toText(),
    viewer2.getPrincipal().toText(),
  ]);
  assert.deepEqual(okOf(await actor.list_viewers("b")), []);
  assert.deepEqual(okOf(await actor.list_viewers("nope")), []);
});

test("add_viewer answers err for anonymous and unknown site", async () => {
  const { actor } = await setup();
  const { owner, anonymous } = identities();
  as(actor, owner);
  assert.equal(errOf(await actor.add_viewer("a", anonymous.getPrincipal())), "invalid viewer");
  assert.equal(errOf(await actor.add_viewer("nope", viewer.getPrincipal())), "unknown site");
  assert.deepEqual(okOf(await actor.list_viewers("a")), []);
  okOf(await actor.remove_viewer("nope", viewer.getPrincipal()));
  okOf(await actor.remove_viewer("a", viewer.getPrincipal()));
});

test("remove_viewer revokes access", async () => {
  const { actor } = await setup();
  const { owner } = identities();
  okOf(await as(actor, owner).add_viewer("a", viewer.getPrincipal()));
  okOf(await actor.remove_viewer("a", viewer.getPrincipal()));
  assert.deepEqual(okOf(await actor.list_viewers("a")), []);
  const d = NOW_DAY();
  assert.match(errOf(await as(actor, viewer).stats("a", BigInt(d - 1), BigInt(d + 1))), /not authorized/);
});

test("delete_site_data keeps viewers, remove_site drops them", async () => {
  const { actor } = await setup();
  const { owner } = identities();
  okOf(await as(actor, owner).add_viewer("a", viewer.getPrincipal()));
  const before = okOf(await actor.list_viewers("a"));
  okOf(await actor.delete_site_data("a"));
  assert.deepEqual(okOf(await actor.list_viewers("a")), before);
  const d = NOW_DAY();
  okOf(await as(actor, viewer).stats("a", BigInt(d - 1), BigInt(d + 1)));

  okOf(await as(actor, owner).remove_site("a"));
  okOf(await actor.add_site("a", ["https://a.example"]));
  assert.deepEqual(okOf(await actor.list_viewers("a")), []);
  await denied(as(actor, viewer), "a");
});

test("viewers survive an upgrade", async () => {
  const { actor, canisterId, wasm } = await setup();
  const { owner } = identities();
  okOf(await as(actor, owner).add_viewer("a", viewer.getPrincipal()));
  const viewers = okOf(await actor.list_viewers("a"));
  const owners = okOf(await actor.get_owners());
  const sites = okOf(await actor.list_sites());
  await upgradeCanister(pic, canisterId, wasm);
  assert.deepEqual(okOf(await actor.list_viewers("a")), viewers);
  assert.deepEqual(okOf(await actor.get_owners()), owners);
  assert.deepEqual(okOf(await actor.list_sites()), sites);
  await allowed(as(actor, viewer), "a");
});

test("anonymous reads only public sites; owner reads all", async () => {
  const { actor } = await setup();
  const { owner, anonymous } = identities();
  okOf(await as(actor, owner).set_site_public("b", true));
  await allowed(actor, "a");
  await allowed(actor, "b");
  as(actor, anonymous);
  await denied(actor, "a");
  await allowed(actor, "b");
  const [fh, th] = hours();
  assert.deepEqual(
    okOf(await actor.overview(fh, th)).map((o) => o.site),
    ["b"],
  );
});
