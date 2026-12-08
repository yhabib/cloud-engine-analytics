// The memory limit, the yaml settings and the beacon guard in the normal state.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { beacon, headWasm, identities, installCanister, startPic, okOf } from "./setup.mjs";

// See delete.test.mjs: give this process its own PocketIC port file.
Object.defineProperty(process, "ppid", { value: process.pid, writable: true, enumerable: true, configurable: true });

const ids = identities();
let pic;
let actor;

const units = { kib: 1024, mib: 1024 ** 2, gib: 1024 ** 3 };
function yamlBytes(key) {
  const yaml = readFileSync(new URL("../canister.yaml", import.meta.url), "utf8");
  const m = yaml.match(new RegExp(`^\\s*${key}:\\s*(\\d+)\\s*(kib|mib|gib)\\s*$`, "mi"));
  assert.ok(m, `${key} is set in canister.yaml`);
  return Number(m[1]) * units[m[2].toLowerCase()];
}

before(async () => {
  pic = await startPic();
  ({ actor } = await installCanister(pic, await headWasm()));
  actor.setIdentity(ids.controller);
  okOf(await actor.add_owner(ids.owner.getPrincipal()));
  actor.setIdentity(ids.owner);
  okOf(await actor.add_site("site-a", ["https://a.example"]));
});
after(async () => {
  await pic?.tearDown();
});

test("an owner reads the limit and lowMemory false", async () => {
  actor.setIdentity(ids.owner);
  const r = okOf(await actor.resources());
  assert.deepEqual(r.memoryLimitBytes, [3221225472n]);
  assert.deepEqual(r.lowMemory, [false]);
});

test("canister.yaml matches the limit and the threshold", async () => {
  actor.setIdentity(ids.owner);
  const r = okOf(await actor.resources());
  assert.equal(yamlBytes("wasm_memory_limit"), 3 * 1024 ** 3);
  assert.equal(BigInt(yamlBytes("wasm_memory_limit")), r.memoryLimitBytes[0]);
  assert.equal(yamlBytes("wasm_memory_threshold"), 256 * 1024 ** 2);
  assert.match(readFileSync(new URL("../canister.yaml", import.meta.url), "utf8"), /wasm_memory_threshold: 256mib/);
});

test("a beacon in the normal state is stored", async () => {
  actor.setIdentity(ids.anonymous);
  const status = await beacon(actor, {
    site: "site-a",
    origin: "https://a.example",
    ip: "203.0.113.5",
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
    body: "n=pageview&p=%2F",
  });
  assert.equal(status, 204);
});
