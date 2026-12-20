import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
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

test("a Content-Type of _headers sets the type of a file with no extension", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "e2e-serve-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, ".well-known"));
  await writeFile(join(root, ".well-known/ic-architecture"), '{"version":"1.0.0"}');
  await writeFile(join(root, ".well-known/other"), "x");
  await writeFile(join(root, "index.html"), "<h1>Home</h1>");
  await writeFile(
    join(root, "_headers"),
    "# a comment\n/.well-known/ic-architecture\n  Content-Type: application/json\n\n/*.html\n  X-Test: page\n",
  );

  const origin = await start(t, root);
  let response = await fetch(`${origin}/.well-known/ic-architecture`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/json");
  assert.equal(response.headers.get("x-test"), null);
  assert.deepEqual(await response.json(), { version: "1.0.0" });

  response = await fetch(`${origin}/.well-known/other`);
  assert.equal(response.headers.get("content-type"), "application/octet-stream");

  response = await fetch(origin);
  assert.equal(response.headers.get("content-type"), "text/html; charset=utf-8");
  assert.equal(response.headers.get("x-test"), "page");

  response = await fetch(`${origin}/_headers`);
  assert.equal(response.status, 404);
});

// The e2e build has the analytics ID of app/vite.config.ts. The manifest is off by default.
test("the e2e build has no architecture manifest", async (t) => {
  const root = fileURLToPath(new URL("../dist-e2e", import.meta.url));
  assert.equal(existsSync(join(root, ".well-known/ic-architecture")), false);
  const origin = await start(t, root);
  const response = await fetch(`${origin}/.well-known/ic-architecture`);
  assert.equal(response.status, 404);
});

test("a build with AGENT_MANIFEST=on serves the architecture manifest as JSON", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "e2e-manifest-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const vite = join(dirname(createRequire(import.meta.url).resolve("vite/package.json")), "bin/vite.js");
  const build = spawnSync(process.execPath, [vite, "build", "--mode", "e2e", "--outDir", root, "--emptyOutDir"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: { ...process.env, AGENT_MANIFEST: "on" },
    encoding: "utf8",
  });
  assert.equal(build.status, 0, build.stderr);

  const origin = await start(t, root);
  const response = await fetch(`${origin}/.well-known/ic-architecture`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/json");
  const manifest = await response.json();
  assert.equal(manifest.canisters.length, 1);
  assert.equal(manifest.canisters[0].id, "rrkah-fqaaa-aaaaa-aaaaq-cai");
});
