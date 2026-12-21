// Keeps the inline-script hashes of _headers right: run after `npm run build:e2e`.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { HttpAgent } from "@icp-sdk/core/agent";
import { headersFor, parseHeaders } from "./headers.mjs";

const dist = fileURLToPath(new URL("../dist-e2e", import.meta.url));
const configFile = join(dist, "_headers");

function htmlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return htmlFiles(path);
    return entry.name.endsWith(".html") ? [path] : [];
  });
}

test("dist-e2e has _headers", () => {
  assert.ok(existsSync(configFile), `${configFile} is missing`);
});

test("every inline script is allowed by script-src", () => {
  const rules = parseHeaders(readFileSync(configFile, "utf8"));
  const csp = headersFor(rules, "/index.html")["content-security-policy"];
  assert.ok(csp, "no Content-Security-Policy for /index.html");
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

test("each header comes from one block only, so no value joins with a comma", () => {
  const rules = parseHeaders(readFileSync(configFile, "utf8"));
  for (const key of [
    "/index.html",
    "/site/index.html",
    "/assets/index-x.js",
    "/fonts/switzer-400.woff2",
    "/icon.svg",
  ]) {
    const counts = new Map();
    for (const rule of rules.filter((r) => r.match.test(key))) {
      for (const [name] of rule.headers) counts.set(name.toLowerCase(), (counts.get(name.toLowerCase()) ?? 0) + 1);
    }
    for (const [name, count] of counts) assert.equal(count, 1, `${key}: ${name} comes from ${count} blocks`);
  }
});

test("hashed assets are immutable, fonts and the tracker are cached and HTML revalidates", () => {
  const rules = parseHeaders(readFileSync(configFile, "utf8"));
  const cache = (key) => headersFor(rules, key)["cache-control"];
  assert.equal(cache("/assets/index-x.js"), "public, max-age=31536000, immutable");
  assert.match(cache("/fonts/switzer-400.woff2"), /^public, max-age=\d+$/);
  assert.equal(cache("/index.html"), "no-cache");
  assert.equal(cache("/site/index.html"), "no-cache");
  for (const key of ["/tracker.js", "/tracker.auto.js"]) {
    assert.equal(cache(key), "public, max-age=86400, stale-while-revalidate=604800");
  }
});

// A source of connect-src allows an origin: 'self', an exact origin, or a wildcard for the sub domains.
function allows(sources, origin, self) {
  const url = new URL(origin);
  return sources.some((source) => {
    if (source === "'self'") return url.origin === self;
    if (!source.startsWith("https://")) return false;
    const host = source.slice("https://".length);
    if (url.protocol !== "https:" || url.port) return false;
    return host.startsWith("*.") ? url.hostname.endsWith(host.slice(1)) : url.hostname === host;
  });
}

test("connect-src allows each host that an HttpAgent picks on an icp.net origin", (t) => {
  const origin = "https://agjos-yaaaa-aaacm-aaakq-cai.icp.net";
  const before = globalThis.window;
  globalThis.window = { location: new URL(origin) };
  t.after(() => {
    if (before === undefined) delete globalThis.window;
    else globalThis.window = before;
  });

  const rules = parseHeaders(readFileSync(configFile, "utf8"));
  const csp = headersFor(rules, "/index.html")["content-security-policy"];
  const connectSrc = csp
    .split(";")
    .map((d) => d.trim())
    .find((d) => d.startsWith("connect-src "));
  assert.ok(connectSrc, "no connect-src directive");
  const sources = connectSrc.split(/\s+/).slice(1);

  // The client of shared/api.ts gives the origin of the page as the host. The sign-in client of the SDK
  // gives no host, so the SDK picks one: icp.net is not in its list of known hosts.
  const store = { get: async () => undefined, set: async () => {}, delete: async () => {} };
  const options = { shouldSyncTime: false, subnetNodeKeyExpirableStore: store };
  const picked = [
    HttpAgent.createSync({ ...options, host: origin }).host.origin,
    HttpAgent.createSync(options).host.origin,
  ];
  assert.deepEqual(picked, [origin, "https://icp-api.io"]);
  for (const host of picked) assert.ok(allows(sources, host, origin), `connect-src does not allow ${host}`);
});
