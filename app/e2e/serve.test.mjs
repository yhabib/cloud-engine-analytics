import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("serves missing paths with or without a custom 404 page", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "e2e-serve-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, "index.html"), "<h1>Home</h1>");

  const script = fileURLToPath(new URL("./serve.mjs", import.meta.url));
  const child = spawn(process.execPath, [script, root, "0"], {
    stdio: ["ignore", "pipe", "inherit"],
  });
  const closed = once(child, "close");
  t.after(async () => {
    child.kill();
    await closed;
  });

  const [output] = await Promise.race([
    once(child.stdout, "data", { signal: AbortSignal.timeout(5000) }),
    closed.then(([code, signal]) => assert.fail(`serve.mjs exited during startup (${code ?? signal})`)),
  ]);
  const origin = output
    .toString()
    .trim()
    .match(/http:\/\/127\.0\.0\.1:\d+$/)?.[0];
  assert.ok(origin, `Expected the listening URL in: ${output}`);

  let response = await fetch(origin);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "<h1>Home</h1>");

  response = await fetch(`${origin}/missing`);
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("content-type"), "text/plain; charset=utf-8");
  assert.equal(await response.text(), "not found");

  response = await fetch(`${origin}/api/v3/canister/x/query`, { method: "POST" });
  assert.equal(response.status, 404);
  assert.equal(await response.text(), "not found");

  response = await fetch(origin);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "<h1>Home</h1>");

  await writeFile(join(root, "404.html"), "<h1>Custom 404</h1>");
  response = await fetch(`${origin}/missing`);
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(await response.text(), "<h1>Custom 404</h1>");
});
