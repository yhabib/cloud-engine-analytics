// Direct ingress calls to http_request_update that cannot be a valid beacon are refused by
// `system func inspect` (the call is rejected), and the stats ranges are clamped.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { beacon, headWasm, identities, installCanister, startPic, okOf } from "./setup.mjs";

const SITE = "ingress-site";
const ORIGIN = "https://ingress.example";
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const BODY = "n=pageview&p=%2F";
const SITE_LIMIT = 3000;
// the start of a minute, so the site window is not rolled by the beacons below
const START = Date.UTC(2026, 2, 10, 12, 0, 0);
const DAY = BigInt(Math.floor(START / 86_400_000));
const HUGE = 1_000_000_000n;

let pic;
let actor;

before(async () => {
  const wasm = await headWasm();
  pic = await startPic();
  await pic.setTime(START);
  await pic.tick();
  ({ actor } = await installCanister(pic, wasm));
  okOf(await actor.add_owner(identities().controller.getPrincipal()));
  okOf(await actor.add_site(SITE, [ORIGIN]));
  okOf(await actor.set_site_public(SITE, true));
});
after(async () => {
  await pic?.tearDown();
});

const call = ({
  method = "POST",
  url = `/e?site=${SITE}`,
  origin = ORIGIN,
  ip = "1.2.3.4",
  size = BODY.length,
} = {}) => {
  const headers = [["user-agent", USER_AGENT]];
  if (origin !== null) headers.push(["origin", origin]);
  if (ip !== null) headers.push(["x-real-ip", ip]);
  return actor.http_request_update({
    method,
    url,
    headers,
    body: new TextEncoder().encode(BODY.padEnd(size, "x")),
    certificate_version: [],
  });
};

test("a valid beacon is accepted", async () => {
  assert.equal(Number((await call({ ip: "9.9.9.9" })).status_code), 204);
});

test("direct calls that cannot be a beacon are rejected", async () => {
  await assert.rejects(call({ method: "GET" }));
  await assert.rejects(call({ url: `/x?site=${SITE}` }));
  await assert.rejects(call({ url: "/e?site=nope" }));
  await assert.rejects(call({ origin: "https://evil.example" }));
  await assert.rejects(call({ origin: null }));
  await assert.rejects(call({ size: 2049 }));
  await assert.rejects(call({ ip: null }));
  await assert.rejects(call({ ip: "" }));
});

test("a body of 2048 bytes passes inspect", async () => {
  const res = await call({ ip: "8.8.8.8", size: 2048 });
  assert.ok([204, 400].includes(Number(res.status_code)));
});

test("a full site window is rejected until the next minute", async () => {
  // Every accepted beacon counts in the site window. The canister does the least work for an
  // engagement beacon with a short user agent, so 3000 of them fill the window fast.
  const send = (i) =>
    beacon(actor, {
      site: SITE,
      origin: ORIGIN,
      ip: `10.0.${Math.floor(i / 150)}.${i % 150}`,
      userAgent: "x",
      body: "n=engagement&p=%2F&e=1&d=1",
    });
  // beacons of earlier tests already count, so send until inspect refuses one
  let accepted = 0;
  let i = 0;
  let full = false;
  while (!full) {
    assert.ok(i < SITE_LIMIT + 1000, "the site window never filled");
    const batch = Array.from({ length: 100 }, () => send(i++));
    for (const r of await Promise.allSettled(batch)) {
      if (r.status === "rejected") full = true;
      else if (r.value === 204) accepted++;
    }
  }
  assert.ok(accepted >= SITE_LIMIT - 10 && accepted <= SITE_LIMIT, `accepted ${accepted}`);
  await assert.rejects(call({ ip: "7.7.7.7" }));
  await pic.advanceTime(60_000);
  await pic.tick();
  assert.equal(Number((await call({ ip: "7.7.7.7" })).status_code), 204);
});

test("stats, hourly and overview with a huge range do not trap", async () => {
  actor.setIdentity(identities().anonymous);
  const stats = okOf(await actor.stats(SITE, DAY, HUGE));
  assert.equal(stats.to, HUGE);
  okOf(await actor.hourly(SITE, 0n, HUGE));
  okOf(await actor.overview(0n, HUGE));
  actor.setIdentity(identities().controller);
});
