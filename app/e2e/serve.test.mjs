import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

async function start(t, root) {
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

  return origin;
}

test("serves missing paths with or without a custom 404 page", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "e2e-serve-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, "index.html"), "<h1>Home</h1>");

  const origin = await start(t, root);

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

test("adds the headers of matching _headers blocks and hides the file", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "e2e-serve-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, "index.html"), "<h1>Home</h1>");
  await writeFile(join(root, "404.html"), "<h1>Custom 404</h1>");
  await writeFile(join(root, "app.js"), "1");
  await mkdir(join(root, "assets", "deep"), { recursive: true });
  await writeFile(join(root, "assets", "deep", "a.css"), "a{}");
  await writeFile(join(root, "_redirects"), "/rewrite /index.html 200\n");
  await writeFile(
    join(root, "_headers"),
    [
      "# comment",
      "/*",
      "  X-All: yes",
      "  X-Joined: one",
      "",
      "/app.js",
      "  X-Exact: yes",
      "  X-Joined: two",
      "",
      "/assets/*",
      "  X-Asset: yes",
      "",
      "/*.html",
      "  X-Html: yes",
      "",
    ].join("\n"),
  );
  const origin = await start(t, root);

  for (const [path, status, html] of [
    ["/", 200, true],
    ["/rewrite", 200, true],
    ["/app.js", 200, false],
    ["/assets/deep/a.css", 200, false],
    ["/missing", 404, true],
  ]) {
    const response = await fetch(origin + path);
    assert.equal(response.status, status, path);
    assert.equal(response.headers.get("x-all"), "yes", path);
    assert.equal(response.headers.get("x-exact"), path === "/app.js" ? "yes" : null, path);
    assert.equal(response.headers.get("x-joined"), path === "/app.js" ? "one, two" : "one", path);
    assert.equal(response.headers.get("x-asset"), path.startsWith("/assets/") ? "yes" : null, path);
    assert.equal(response.headers.get("x-html"), html ? "yes" : null, path);
  }

  const config = await fetch(`${origin}/_headers`);
  assert.equal(config.status, 404);
  assert.equal(await config.text(), "<h1>Custom 404</h1>");
});
