// Path patterns: set by an owner, applied to beacons, listed, kept over an upgrade, dropped by remove_site.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import {
  beacon,
  headWasm,
  identities,
  idlFactory,
  installCanister,
  startPic,
  trapMessage,
  upgradeCanister,
  SELF_UPGRADE,
  okOf,
} from "./setup.mjs";

const SITE = "patterns-site";
const ORIGIN = "https://patterns.example";
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const START = Date.UTC(2026, 2, 10, 12, 0, 0);
const DAY = BigInt(Math.floor(START / 86_400_000));

let pic;
let actor;
let canisterId;
let wasm;

before(async () => {
  wasm = await headWasm();
  pic = await startPic();
  await pic.setTime(START);
  await pic.tick();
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

const send = (ip, body) => beacon(actor, { site: SITE, origin: ORIGIN, ip, userAgent: USER_AGENT, body });
const patterns = async () => okOf(await actor.list_sites()).find((s) => s.id === SITE)?.pathPatterns;

test("a site starts without patterns", async () => {
  assert.deepEqual(await patterns(), []);
});

test("beacons are grouped by the pattern", async () => {
  await actor.set_path_patterns(SITE, ["/proposal/:id"]);
  assert.equal(await send("1.1.1.1", "n=pageview&p=%2Fproposal%2F1"), 204);
  assert.equal(await send("2.2.2.2", "n=pageview&p=%2Fproposal%2F2"), 204);
  const stats = okOf(await actor.stats(SITE, DAY, DAY));
  const rows = stats.paths.filter((r) => r.key === "/proposal/:id");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].views, 2n);
  assert.equal(stats.paths.length, 1);
});

test("errors", async () => {
  const { owner, anonymous } = identities();
  actor.setIdentity(anonymous);
  assert.match(await trapMessage(actor.set_path_patterns(SITE, [])), /not an owner/);
  actor.setIdentity(owner);
  assert.match(await trapMessage(actor.set_path_patterns("nope", [])), /unknown site/);
  assert.match(
    await trapMessage(actor.set_path_patterns(SITE, ["/a/:id", "/proposal/123"])),
    /invalid path pattern: \/proposal\/123/,
  );
  assert.match(
    await trapMessage(
      actor.set_path_patterns(
        SITE,
        Array.from({ length: 51 }, (_, i) => `/p${i}/:id`),
      ),
    ),
    /too many path patterns/,
  );
  assert.deepEqual(await patterns(), ["/proposal/:id"]);
});

test("patterns survive an upgrade; remove_site drops them", async () => {
  await actor.set_path_patterns(SITE, ["/proposal/:id", "/a/:b", "/proposal/:id"]);
  assert.deepEqual(await patterns(), ["/proposal/:id", "/a/:b"]);

  // The migration build cannot upgrade to itself (M0263), see SELF_UPGRADE.
  if (SELF_UPGRADE) await upgradeCanister(pic, canisterId, wasm);
  const upgraded = pic.createActor({ idlFactory, canisterId });
  upgraded.setIdentity(identities().owner);
  assert.deepEqual(okOf(await upgraded.list_sites())[0].pathPatterns, ["/proposal/:id", "/a/:b"]);

  okOf(await upgraded.remove_site(SITE));
  okOf(await upgraded.add_site(SITE, [ORIGIN]));
  assert.deepEqual(okOf(await upgraded.list_sites())[0].pathPatterns, []);
});
