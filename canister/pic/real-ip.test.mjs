// The x-real-ip header of the beacon endpoint: `system func inspect` rejects a direct call with a
// missing or empty header, any other value goes on.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { beacon, headWasm, identities, installCanister, startPic, okOf } from "./setup.mjs";

const SITE = "real-ip-site";
const ORIGIN = "https://real-ip.example";
const USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const BODY = "n=pageview&p=%2F";

let pic;
let actor;

before(async () => {
  pic = await startPic();
  ({ actor } = await installCanister(pic, await headWasm()));
  okOf(await actor.add_owner(identities().controller.getPrincipal()));
  okOf(await actor.add_site(SITE, [ORIGIN]));
});
after(async () => {
  await pic?.tearDown();
});

const send = (ip) => beacon(actor, { site: SITE, origin: ORIGIN, ip, userAgent: USER_AGENT, body: BODY });

test("a beacon with an x-real-ip header is accepted", async () => {
  assert.equal(await send("1.2.3.4"), 204);
});

test("a beacon with an empty x-real-ip header is rejected", async () => {
  await assert.rejects(send(""));
});

test("a beacon without an x-real-ip header is rejected", async () => {
  await assert.rejects(
    actor.http_request_update({
      method: "POST",
      url: `/e?site=${SITE}`,
      headers: [
        ["origin", ORIGIN],
        ["user-agent", USER_AGENT],
        ["content-type", "text/plain"],
      ],
      body: new TextEncoder().encode(BODY),
      certificate_version: [],
    }),
  );
});
