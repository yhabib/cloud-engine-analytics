// The status codes that a browser sees: requests go through the HTTP gateway of PocketIC, which
// verifies the certificate of each query response as the production gateway does.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { headWasm, identities, installCanister, okOf, startPic, upgradeCanister } from "./setup.mjs";

const SITE = "gateway-site";
const ORIGIN = "https://gateway.example";
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const BODY = "n=pageview&p=%2F";

let pic;
let actor;
let canisterId;
let port;

before(async () => {
  const wasm = await headWasm();
  pic = await startPic();
  ({ actor, canisterId } = await installCanister(pic, wasm));
  okOf(await actor.add_owner(identities().controller.getPrincipal()));
  okOf(await actor.add_site(SITE, [ORIGIN]));
  // the certificate must also be correct after an upgrade
  await upgradeCanister(pic, canisterId, wasm);
  port = await pic.makeLive();
});
after(async () => {
  await pic?.tearDown();
});

const send = ({ method = "POST", path = `/e?site=${SITE}`, origin = ORIGIN, body = BODY } = {}) =>
  new Promise((resolve, reject) => {
    const headers = {
      host: `${canisterId}.localhost:${port}`,
      "user-agent": USER_AGENT,
    };
    if (origin !== null) headers.origin = origin;
    const req = request({ host: "127.0.0.1", port, method, path, headers }, (res) => {
      let text = "";
      res.on("data", (d) => (text += d));
      res.on("end", () =>
        resolve({
          status: res.statusCode,
          text,
          cors: res.headers["access-control-allow-origin"],
        }),
      );
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end(method === "GET" ? undefined : body);
  });

/** The page views of the site in all time. */
const views = async () => {
  const today = BigInt(Math.floor(Date.now() / 86_400_000));
  return Number(okOf(await actor.stats(SITE, today - 1n, today + 1n)).total.views);
};

test("a beacon from a wrong origin gets 403 and is not counted", async () => {
  const forbidden = { status: 403, text: "forbidden", cors: "*" };
  assert.deepEqual(await send({ origin: "https://evil.example" }), forbidden);
  assert.deepEqual(await send({ origin: null }), forbidden);
  assert.deepEqual(await send({ path: "/e?site=nope" }), forbidden);
  assert.equal(await views(), 0);
});

test("a beacon from an allowed origin gets 204 and is counted", async () => {
  assert.deepEqual(await send(), { status: 204, text: "", cors: "*" });
  assert.equal(await views(), 1);
});

test("a body that is too large gets 400 and an unknown path gets 404", async () => {
  assert.deepEqual(await send({ body: BODY.padEnd(2049, "x") }), {
    status: 400,
    text: "bad request",
    cors: "*",
  });
  assert.deepEqual(await send({ method: "GET", path: "/other" }), {
    status: 404,
    text: "not found",
    cors: "*",
  });
  assert.equal(await views(), 1);
});
