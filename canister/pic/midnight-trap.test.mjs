// A trap in the midnight reset of one site stops neither the other sites, nor the timer, nor the beacons.
import { test } from "node:test";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { beacon, buildWasm, identities, installCanister, okOf, startPic } from "./setup.mjs";

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const START = Date.UTC(2026, 2, 10, 12, 0, 0);
const DAY = Math.floor(START / 86_400_000);

/** The canister of this checkout, with a trap in `start` for one site and in `tidy` for another one. */
async function wasmWithTraps() {
  const canister = join(import.meta.dirname, "..");
  const copy = join(import.meta.dirname, "dist", "midnight-trap");
  rmSync(copy, { recursive: true, force: true });
  mkdirSync(copy, { recursive: true });
  for (const name of ["mops.toml", "mops.lock", "src"])
    cpSync(join(canister, name), join(copy, name), { recursive: true });
  const file = join(copy, "src", "SiteReset.mo");
  let source = readFileSync(file, "utf8");
  for (const [head, site] of [
    ["  public func start(s : State, site : Text) : State {\n", "bad-start"],
    ["  public func tidy(s : State, site : Text, today : Nat) : State {\n", "bad-tidy"],
  ]) {
    assert.ok(source.includes(head), `no such line in SiteReset.mo: ${head}`);
    source = source.replace(head, `${head}    assert site != "${site}";\n`);
  }
  writeFileSync(file, source);
  return buildWasm(copy, join(import.meta.dirname, "dist", "midnight-trap.wasm"));
}

test("a trap in the reset of one site", { timeout: 300_000 }, async () => {
  const wasm = await wasmWithTraps();
  const { controller, owner } = identities();
  const pic = await startPic();
  try {
    await pic.setTime(START);
    await pic.tick();
    const { actor, canisterId } = await installCanister(pic, wasm);
    actor.setIdentity(controller);
    okOf(await actor.add_owner(owner.getPrincipal()));
    actor.setIdentity(owner);
    const origin = (site) => `https://${site}.example`;
    // The sites that trap come first.
    for (const site of ["bad-start", "bad-tidy", "good"]) okOf(await actor.add_site(site, [origin(site)]));
    const send = (site) => beacon(actor, { site, origin: origin(site), ip: "10.4.0.1", userAgent: UA, body: "p=%2F" });
    const days = async (site) => okOf(await actor.raw_hit_days(site)).map((d) => Number(d.day));
    const at = async (day) => {
      await pic.setTime((day * 86_400 + 60) * 1000);
      for (let i = 0; i < 10; i++) await pic.tick();
    };

    for (const site of ["bad-tidy", "good"]) assert.equal(await send(site), 204);
    await at(DAY + 1);
    // The site with the failed tidy still takes page views, and its visitor is new on the new day.
    for (const site of ["bad-tidy", "good"]) {
      assert.equal(await send(site), 204);
      const { total } = okOf(await actor.stats(site, BigInt(DAY + 1), BigInt(DAY + 1)));
      assert.deepEqual([total.views, total.visitors, total.sessions], [1n, 1n, 1n], site);
    }

    // No beacon from here, so only the timer can drop a day. It runs at each of the two midnights.
    await at(DAY + 90);
    assert.deepEqual(await days("good"), [DAY + 1]);
    await at(DAY + 91);
    assert.deepEqual(await days("good"), []);
    assert.deepEqual(await days("bad-tidy"), [DAY, DAY + 1]);

    const logs = await pic.fetchCanisterLogs({ canisterId, sender: controller.getPrincipal() });
    const text = logs.map((r) => new TextDecoder().decode(r.content)).join("\n");
    assert.match(text, /The daily reset of the site bad-start failed: /);
    assert.match(text, /The daily reset of the site bad-tidy failed: /);
    assert.doesNotMatch(text, /The daily reset of the site good failed/);
  } finally {
    await pic.tearDown();
  }
});
