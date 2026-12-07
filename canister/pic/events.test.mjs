// Custom event counts and unique visitors, preserved across a canister upgrade.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import {
  beacon,
  headWasm,
  identities,
  idlFactory,
  installCanister,
  startPic,
  upgradeCanister,
  SELF_UPGRADE,
  okOf,
} from "./setup.mjs";

const SITE = "events-site";
const ORIGIN = "https://events.example";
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
  okOf(await actor.add_owner(identities().controller.getPrincipal()));
  okOf(await actor.add_site(SITE, [ORIGIN]));
});

after(async () => {
  await pic?.tearDown();
});

const send = (ip, body) => beacon(actor, { site: SITE, origin: ORIGIN, ip, userAgent: USER_AGENT, body });

test("custom events count views and unique visitors and survive upgrade", async () => {
  assert.equal(await send("1.2.3.4", "n=pageview&p=%2F"), 204);
  assert.equal(await send("5.6.7.8", "n=pageview&p=%2F"), 204);
  assert.equal(await send("1.2.3.4", "n=signup&p=%2F"), 204);
  assert.equal(await send("1.2.3.4", "n=signup&p=%2F"), 204);
  assert.equal(await send("5.6.7.8", "n=signup&p=%2F"), 204);

  const expected = [{ name: "signup", count: 3n, visitors: 2n }];
  const beforeUpgrade = okOf(await actor.stats(SITE, DAY, DAY));
  assert.deepEqual(beforeUpgrade.events, expected);

  // The migration build cannot upgrade to itself (M0263), see SELF_UPGRADE.
  if (SELF_UPGRADE) {
    await upgradeCanister(pic, canisterId, wasm);
    const upgraded = pic.createActor({ idlFactory, canisterId });
    upgraded.setIdentity(identities().controller);
    const afterUpgrade = okOf(await upgraded.stats(SITE, DAY, DAY));
    assert.deepEqual(afterUpgrade.events, expected);
  }
});

const headerOf = (res, name) => res.headers.filter(([k]) => k.toLowerCase() === name).map(([, v]) => v);

test("event responses carry access-control-allow-origin: *", async () => {
  const request = (origin) => ({
    method: "POST",
    url: `/e?site=${SITE}`,
    headers: [
      ["origin", origin],
      ["x-real-ip", "9.9.9.9"],
      ["user-agent", USER_AGENT],
      ["content-type", "text/plain"],
    ],
    body: new TextEncoder().encode("n=pageview&p=%2F"),
    certificate_version: [],
  });
  const ok = await actor.http_request_update(request(ORIGIN));
  assert.equal(Number(ok.status_code), 204);
  assert.deepEqual(headerOf(ok, "access-control-allow-origin"), ["*"]);

  const refused = await actor.http_request(request("https://unknown.example"));
  assert.equal(Number(refused.status_code), 403);
  assert.deepEqual(headerOf(refused, "access-control-allow-origin"), ["*"]);
});
