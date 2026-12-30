// The first beacon of a site and day waits for the random bytes of the salt. Other messages run during that wait.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { headWasm, idlFactory, identities, installCanister, okOf, startPic } from "./setup.mjs";

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const START = Date.UTC(2026, 2, 10, 23, 59, 0);
const DAY = Math.floor(START / 86_400_000);
const { controller, owner } = identities();

let pic;
let actor;
let deferred;
before(async () => {
  pic = await startPic();
  await pic.setTime(START);
  await pic.tick();
  const installed = await installCanister(pic, await headWasm());
  actor = installed.actor;
  actor.setIdentity(controller);
  okOf(await actor.add_owner(owner.getPrincipal()));
  actor.setIdentity(owner);
  // A deferred actor sends a call and runs no round, so the test decides what runs during the wait.
  const { canisterId } = installed;
  deferred = pic.createDeferredActor({ idlFactory, canisterId, sender: owner.getPrincipal() });
});
after(async () => {
  await pic?.tearDown();
});

const origin = (site) => `https://${site}.example`;
/** Sends a beacon of one visitor and gives a function that waits for its HTTP status. */
async function send(site) {
  const answer = await deferred.http_request_update({
    method: "POST",
    url: `/e?site=${site}`,
    headers: [
      ["origin", origin(site)],
      ["x-real-ip", "10.4.0.1"],
      ["user-agent", UA],
    ],
    body: new TextEncoder().encode("p=%2F"),
    certificate_version: [],
  });
  return async () => Number((await answer()).status_code);
}
const total = async (site, day) => okOf(await actor.stats(site, BigInt(day), BigInt(day))).total;

test("a site that goes during the wait gets no state", async () => {
  okOf(await actor.add_site("gone", [origin("gone")]));
  const status = await send("gone");
  // Both calls run in the next round, in this order. The random bytes come in a later round.
  const removed = await deferred.remove_site("gone");
  assert.equal(await status(), 403);
  okOf(await removed());

  okOf(await actor.add_site("gone", [origin("gone")]));
  assert.equal((await total("gone", DAY)).views, 0n);
  assert.deepEqual(okOf(await actor.raw_hit_days("gone")), []);
});

test("a beacon that waits over the local midnight counts on the new day, with the salt of that day", async () => {
  okOf(await actor.add_site("late", [origin("late")]));
  const status = await send("late");
  // The beacon starts on the old day in this round, and has its random bytes in a later round.
  await pic.tick();
  assert.equal((await total("late", DAY)).views, 0n);
  await pic.setTime((DAY + 1) * 86_400_000 + 1000);
  assert.equal(await status(), 204);
  assert.equal((await total("late", DAY)).views, 0n);

  // The same visitor again: the salt did not change, so it is one visitor with one session.
  assert.equal(await (await send("late"))(), 204);
  const day = await total("late", DAY + 1);
  assert.deepEqual([day.views, day.visitors, day.sessions], [2n, 1n, 1n]);
});
