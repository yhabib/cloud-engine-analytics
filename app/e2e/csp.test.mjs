// Keeps the inline-script hashes of .ic-assets.json5 right: run after `npm run build:e2e`.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../dist-e2e", import.meta.url));
const configFile = join(dist, ".ic-assets.json5");

function htmlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return htmlFiles(path);
    return entry.name.endsWith(".html") ? [path] : [];
  });
}

test("dist-e2e has .ic-assets.json5", () => {
  assert.ok(existsSync(configFile), `${configFile} is missing`);
});

test("every inline script is allowed by script-src", () => {
  const rules = JSON.parse(readFileSync(configFile, "utf8"));
  const csp = rules.find((rule) => rule.match === "**/*")?.headers?.["Content-Security-Policy"];
  assert.ok(csp, "no Content-Security-Policy for **/*");
  const scriptSrc = csp
    .split(";")
    .map((d) => d.trim())
    .find((d) => d.startsWith("script-src "));
  assert.ok(scriptSrc, "no script-src directive");
  assert.ok(!/'unsafe-(inline|eval)'/.test(scriptSrc), "script-src must not allow unsafe-inline or unsafe-eval");

  const files = htmlFiles(dist);
  assert.ok(files.length > 0, "no HTML files in dist-e2e");
  for (const file of files) {
    const html = readFileSync(file, "utf8");
    for (const [, attrs, code] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (/\ssrc\s*=/i.test(attrs)) continue;
      const hash = `'sha256-${createHash("sha256").update(code).digest("base64")}'`;
      assert.ok(scriptSrc.split(/\s+/).includes(hash), `${file}: inline script hash ${hash} is not in script-src`);
    }
  }
});
