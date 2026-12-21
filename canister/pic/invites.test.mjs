// Invite links: an owner makes one, and the person who accepts it becomes an owner or a viewer of one site.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createIdentity } from "@dfinity/pic";
import {
  errOf,
  headWasm,
  identities,
  installCanister,
  okOf,
  runTimers,
  startPic,
  trapMessage,
  upgradeCanister,
} from "./setup.mjs";

// See access.test.mjs: one PocketIC server for each test process.
Object.defineProperty(process, "ppid", { value: process.pid, writable: true, enumerable: true, configurable: true });

const INVALID = "invalid invite";
const WRONG = "0".repeat(32);
const WEEK_MS = 7 * 86_400_000;
const WEEK_NS = BigInt(WEEK_MS) * 1_000_000n;
const guest = createIdentity("analytics-pic-guest");
const guest2 = createIdentity("analytics-pic-guest-2");
const ids = identities();
const text = (p) => p.getPrincipal().toText();

let pic;
before(async () => {
  pic = await startPic();
});
after(async () => {
  await pic?.tearDown();
});

/** A fresh canister with one owner and the private sites 'a' and 'b'. */
async function setup() {
  const { actor, canisterId } = await installCanister(pic, await headWasm());
  await runTimers(pic);
  const as = (identity) => {
    actor.setIdentity(identity);
    return actor;
  };
  okOf(await as(ids.controller).add_owner(ids.owner.getPrincipal()));
  for (const site of ["a", "b"]) okOf(await as(ids.owner).add_site(site, [`https://${site}.example`]));
  const invite = async (role, by = ids.owner) => okOf(await as(by).create_invite(role));
  const open = async () => okOf(await as(ids.owner).list_invites());
  const day = () => BigInt(Math.floor(Date.now() / 86_400_000));
  const reads = async (who, site) => "ok" in (await as(who).stats(site, day() - 1n, day() + 1n));
  return { as, canisterId, invite, open, reads };
}

test("an owner invite makes an owner, one time", async () => {
  const { as, invite, open } = await setup();
  const made = await invite({ owner: null });
  assert.match(made.secret, /^[0-9a-f]{32}$/);
  const [info] = await open();
  assert.deepEqual(Object.keys(info).sort(), ["createdAt", "createdBy", "expiresAt", "id", "role"]);
  assert.deepEqual(info.role, { owner: null });
  assert.equal(info.id, made.id);
  assert.equal(info.createdBy.toText(), text(ids.owner));
  assert.equal(info.expiresAt, made.expiresAt);
  assert.equal(info.expiresAt - info.createdAt, WEEK_NS);

  const other = await invite({ viewer: "a" }); // stays open, so inspect lets the next calls in
  assert.deepEqual(okOf(await as(guest).accept_invite(made.secret)), { role: { owner: null }, used: true });
  assert.deepEqual(okOf(await as(guest).get_owners()).map(String), [text(ids.owner), text(guest)]);
  assert.deepEqual(
    (await open()).map((i) => i.id),
    [other.id],
  );
  // the second use, by another person and by the same person
  assert.equal(errOf(await as(guest2).accept_invite(made.secret)), INVALID);
  assert.equal(errOf(await as(ids.stranger).accept_invite(made.secret)), INVALID);
  assert.ok(errOf(await as(guest2).get_owners()).includes("not authorized"));
});

test("a viewer invite gives one site only", async () => {
  const { as, invite, reads } = await setup();
  const made = await invite({ viewer: "a" });
  assert.equal(await reads(guest, "a"), false);
  assert.deepEqual(okOf(await as(guest).accept_invite(made.secret)), { role: { viewer: "a" }, used: true });
  assert.equal(await reads(guest, "a"), true);
  assert.equal(await reads(guest, "b"), false);
  assert.deepEqual(okOf(await as(ids.owner).list_viewers("a")).map(String), [text(guest)]);
  assert.ok(errOf(await as(guest).list_sites()).includes("not an owner"));
  // no invite is open now: inspect refuses the call
  assert.ok((await trapMessage(as(guest2).accept_invite(made.secret))).includes(INVALID));
});

test("a wrong secret, an anonymous caller and a long input fail with one text", async () => {
  const { as, invite, open } = await setup();
  const made = await invite({ owner: null });
  const near = made.secret.slice(0, -1) + (made.secret.endsWith("0") ? "1" : "0");
  for (const wrong of [WRONG, near, "", "invite", made.secret.slice(0, 16)]) {
    assert.equal(errOf(await as(guest).accept_invite(wrong)), INVALID, wrong);
  }
  assert.ok((await trapMessage(as(ids.anonymous).accept_invite(made.secret))).includes(INVALID));
  assert.ok((await trapMessage(as(guest).accept_invite("0".repeat(200)))).includes(INVALID));
  assert.equal((await open()).length, 1);
  assert.deepEqual(okOf(await as(ids.owner).get_owners()).map(String), [text(ids.owner)]);
});

test("an invite ends after 7 days", async () => {
  const { as, invite, open } = await setup();
  const early = await invite({ owner: null });
  const late = await invite({ owner: null });
  const keep = await invite({ viewer: "a" });
  await pic.advanceTime(WEEK_MS - 60_000);
  await pic.tick();
  okOf(await as(guest).accept_invite(early.secret));
  await pic.advanceTime(120_000);
  await pic.tick();
  // a new invite stays open, so inspect lets the call in
  const fresh = await invite({ viewer: "b" });
  assert.equal(errOf(await as(guest2).accept_invite(late.secret)), INVALID);
  assert.equal(errOf(await as(guest2).accept_invite(keep.secret)), INVALID);
  assert.deepEqual(
    (await open()).map((i) => i.id),
    [fresh.id],
  );
  assert.ok(errOf(await as(guest2).get_owners()).includes("not authorized"));
});

test("a revoked invite does not work", async () => {
  const { as, invite, open } = await setup();
  const made = await invite({ owner: null });
  const other = await invite({ owner: null });
  okOf(await as(ids.owner).revoke_invite(made.id));
  okOf(await as(ids.owner).revoke_invite(made.id)); // again: no error
  assert.equal(errOf(await as(guest).accept_invite(made.secret)), INVALID);
  assert.deepEqual(
    (await open()).map((i) => i.id),
    [other.id],
  );
  okOf(await as(guest).accept_invite(other.secret));
});

test("only an owner creates, lists and revokes invites", async () => {
  const { as, invite, open } = await setup();
  const made = await invite({ owner: null });
  okOf(await as(ids.owner).add_viewer("a", guest.getPrincipal()));
  for (const who of [ids.stranger, guest, ids.anonymous]) {
    assert.ok((await trapMessage(as(who).create_invite({ owner: null }))).includes("not an owner"));
    assert.ok((await trapMessage(as(who).revoke_invite(made.id))).includes("not an owner"));
    assert.equal(errOf(await as(who).list_invites()), "not an owner");
  }
  // a controller passes inspect, and the method refuses it
  assert.equal(errOf(await as(ids.controller).create_invite({ owner: null })), "not an owner");
  assert.equal(errOf(await as(ids.controller).revoke_invite(made.id)), "not an owner");
  assert.equal(errOf(await as(ids.controller).list_invites()), "not an owner");
  assert.equal((await open()).length, 1);
  assert.equal(errOf(await as(ids.owner).create_invite({ viewer: "no-such-site" })), "unknown site");
});

test("an invite does not lower access, and only the owner who made a link opens it without using it", async () => {
  const { as, invite, open, reads } = await setup();
  const viewerLink = await invite({ viewer: "a" });
  const ownerLink = await invite({ owner: null });
  // the owner who made the links opens them: nothing changes, and the links stay open
  assert.deepEqual(okOf(await as(ids.owner).accept_invite(viewerLink.secret)), { role: { viewer: "a" }, used: false });
  assert.deepEqual(okOf(await as(ids.owner).accept_invite(ownerLink.secret)), { role: { owner: null }, used: false });
  assert.deepEqual(okOf(await as(ids.owner).get_owners()).map(String), [text(ids.owner)]);
  assert.deepEqual(okOf(await as(ids.owner).list_viewers("a")), []);
  assert.equal((await open()).length, 2);
  // a viewer becomes an owner with an owner link, and reads each site
  okOf(await as(guest).accept_invite(viewerLink.secret));
  assert.deepEqual(okOf(await as(guest).accept_invite(ownerLink.secret)), { role: { owner: null }, used: true });
  assert.equal(await reads(guest, "b"), true);
  // another owner opens a viewer link: that owner stays an owner, is not a viewer, and the link ends
  const forB = await invite({ viewer: "b" });
  const keep = await invite({ viewer: "a" });
  assert.deepEqual(okOf(await as(guest).accept_invite(forB.secret)), { role: { viewer: "b" }, used: true });
  assert.deepEqual(okOf(await as(ids.owner).list_viewers("b")), []);
  assert.equal(okOf(await as(ids.owner).get_owners()).length, 2);
  assert.deepEqual(
    (await open()).map((i) => i.id),
    [keep.id],
  );
});

test("a person who has the access uses the link up, so the link does not bring the access back later", async () => {
  const { as, invite, open, reads } = await setup();
  const first = await invite({ viewer: "a" });
  const second = await invite({ viewer: "a" });
  const ownerLink = await invite({ owner: null });
  const ownerLink2 = await invite({ owner: null });
  const keep = await invite({ viewer: "b" }); // stays open, so inspect lets the calls in
  okOf(await as(guest).accept_invite(first.secret));
  // open, remove, open again: a viewer
  assert.deepEqual(okOf(await as(guest).accept_invite(second.secret)), { role: { viewer: "a" }, used: true });
  okOf(await as(ids.owner).remove_viewer("a", guest.getPrincipal()));
  assert.equal(errOf(await as(guest).accept_invite(second.secret)), INVALID);
  assert.equal(await reads(guest, "a"), false);
  // open, remove, open again: an owner
  okOf(await as(guest2).accept_invite(ownerLink.secret));
  assert.deepEqual(okOf(await as(guest2).accept_invite(ownerLink2.secret)), { role: { owner: null }, used: true });
  okOf(await as(ids.owner).remove_owner(guest2.getPrincipal()));
  assert.equal(errOf(await as(guest2).accept_invite(ownerLink2.secret)), INVALID);
  assert.deepEqual(okOf(await as(ids.owner).get_owners()).map(String), [text(ids.owner)]);
  assert.deepEqual(
    (await open()).map((i) => i.id),
    [keep.id],
  );
});

test("of two accepts of one link at the same time, one wins", async () => {
  const { canisterId, invite } = await setup();
  const made = await invite({ owner: null });
  await invite({ viewer: "a" });
  const { idlFactory } = await import("./setup.mjs");
  const a = pic.createActor({ idlFactory, canisterId });
  const b = pic.createActor({ idlFactory, canisterId });
  a.setIdentity(guest);
  b.setIdentity(guest2);
  const results = await Promise.all([a.accept_invite(made.secret), b.accept_invite(made.secret)]);
  assert.equal(results.filter((r) => "ok" in r).length, 1);
  assert.equal(results.filter((r) => "err" in r && r.err === INVALID).length, 1);
  a.setIdentity(ids.owner);
  assert.equal(okOf(await a.get_owners()).length, 2);
});

test("20 invites can be open, and ended or revoked invites do not count", async () => {
  const { as, invite, open } = await setup();
  const made = [];
  for (let i = 0; i < 20; i++) made.push(await invite(i % 2 ? { owner: null } : { viewer: "a" }));
  assert.equal(new Set(made.map((m) => m.secret)).size, 20);
  assert.equal(errOf(await as(ids.owner).create_invite({ owner: null })), "too many open invites");
  okOf(await as(ids.owner).revoke_invite(made[0].id));
  await invite({ owner: null });
  assert.equal(errOf(await as(ids.owner).create_invite({ owner: null })), "too many open invites");
  assert.equal((await open()).length, 20);
  await pic.advanceTime(WEEK_MS + 1000);
  await pic.tick();
  assert.equal((await open()).length, 0);
  await invite({ owner: null });
  assert.equal((await open()).length, 1);
});

test("the invites of a removed owner stop", async () => {
  const { as, invite, open } = await setup();
  okOf(await as(ids.owner).add_owner(guest.getPrincipal()));
  const mine = await invite({ owner: null });
  const theirs = await invite({ owner: null }, guest);
  const theirs2 = await invite({ viewer: "a" }, guest);
  assert.equal((await open()).length, 3);
  okOf(await as(ids.owner).remove_owner(guest.getPrincipal()));
  assert.deepEqual(
    (await open()).map((i) => i.id),
    [mine.id],
  );
  // the removed owner cannot come back with a link that they made
  assert.equal(errOf(await as(guest).accept_invite(theirs.secret)), INVALID);
  assert.equal(errOf(await as(guest2).accept_invite(theirs2.secret)), INVALID);
  assert.deepEqual(okOf(await as(ids.owner).get_owners()).map(String), [text(ids.owner)]);

  // set_owners: the invites of an owner who is not in the new list stop
  okOf(await as(ids.controller).set_owners([guest.getPrincipal()]));
  assert.deepEqual(okOf(await as(guest).list_invites()), []);
  await invite({ viewer: "b" }, guest);
  assert.equal(errOf(await as(guest2).accept_invite(mine.secret)), INVALID);
});

test("the invites of a removed site stop", async () => {
  const { as, invite, open } = await setup();
  const forA = await invite({ viewer: "a" });
  const forB = await invite({ viewer: "b" });
  okOf(await as(ids.owner).remove_site("a"));
  assert.deepEqual(
    (await open()).map((i) => i.id),
    [forB.id],
  );
  okOf(await as(ids.owner).add_site("a", ["https://a.example"]));
  assert.equal(errOf(await as(guest).accept_invite(forA.secret)), INVALID);
  okOf(await as(guest).accept_invite(forB.secret));
});

test("the invites are still open after an upgrade, and no secret is in the log", async () => {
  const { as, canisterId, invite, open, reads } = await setup();
  const made = await invite({ viewer: "a" });
  const before = await open();
  await upgradeCanister(pic, canisterId, await headWasm());
  await runTimers(pic);
  assert.deepEqual(await open(), before);
  okOf(await as(guest).accept_invite(made.secret));
  assert.equal(await reads(guest, "a"), true);
  const records = await pic.fetchCanisterLogs({ canisterId, sender: ids.controller.getPrincipal() });
  const log = records.map((r) => new TextDecoder().decode(r.content)).join("\n");
  assert.ok(!log.includes(made.secret));
  // with an owner from the start of this log, there is one setup code line (from the install) and nothing more
  assert.equal(records.length, 1);
});
