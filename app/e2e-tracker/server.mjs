// Local two-origin server for tracker browser tests.
// - http://127.0.0.1:4180 serves probe pages and the built tracker (/tracker/*).
// - http://localhost:4181 plays the analytics canister (cross-origin) and records requests.
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const trackerDistDir = resolve(here, "../../tracker/dist");
const beaconBundlePath = resolve(here, "../../tracker/probe-dist/beacon.js");
const corsFixturePath = resolve(here, "../../canister/test/fixtures/cors.mo");

const PROBE_PORT = 4180;
const CANISTER_PORT = 4181;
const POLICIES = new Set(["no-referrer", "same-origin", "none"]);
const KINDS = new Set(["beacon", "fetch"]);
const TYPES = {
  ".js": "text/javascript; charset=utf-8",
  ".map": "application/json; charset=utf-8",
};

function loadCanisterCorsHeaders() {
  if (!existsSync(corsFixturePath)) return {};
  const headers = {};
  const pattern = /^\s*\("([^"]+)", "([^"]*)"\),$/;
  for (const line of readFileSync(corsFixturePath, "utf8").split(/\r?\n/)) {
    const match = pattern.exec(line);
    if (match) headers[match[1]] = match[2];
  }
  return headers;
}

const canisterCorsHeaders = loadCanisterCorsHeaders();

function lookupTrackerFile(pathname) {
  const rel = pathname.slice("/tracker/".length);
  if (!rel) return null;
  let decoded;
  try {
    decoded = decodeURIComponent(rel);
  } catch {
    return null;
  }
  const file = resolve(join(trackerDistDir, decoded));
  if (!file.startsWith(trackerDistDir + sep)) return null;
  return existsSync(file) && statSync(file).isFile() ? file : null;
}

function renderProbeHtml(policy, kind, id) {
  const meta = policy === "none" ? "" : `<meta name="referrer" content="${policy}">`;
  const endpoint = `http://localhost:${CANISTER_PORT}/e?site=s&id=${encodeURIComponent(id)}`;
  const body = "n=&p=%2F";
  const sendCall =
    kind === "beacon"
      ? `navigator.sendBeacon(${JSON.stringify(endpoint)}, ${JSON.stringify(body)});`
      : `fetch(${JSON.stringify(endpoint)}, { method: "POST", body: ${JSON.stringify(body)}, keepalive: true, mode: "cors", credentials: "omit" }).catch(() => {});`;
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
${meta}
<title>probe</title>
</head>
<body>
<script>${sendCall}</script>
</body>
</html>`;
}

// Probe page that runs the real `send` from src/beacon.ts (bundled as the global `ceaBeacon`).
function renderSendHtml(id) {
  const endpoint = `http://localhost:${CANISTER_PORT}/e?site=s&id=${encodeURIComponent(id)}`;
  const beacon = { n: "", p: "/a b", r: "", u: "x", m: "", c: "", f: "", l: "en", z: "Europe/Zurich" };
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="referrer" content="no-referrer">
<title>send</title>
<script src="/beacon.js"></script>
</head>
<body>
<script>window.sendResult = ceaBeacon.send(${JSON.stringify(endpoint)}, ${JSON.stringify(beacon)});</script>
</body>
</html>`;
}

function renderAutoEventsHtml(site) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Automatic events</title>
<script defer src="/tracker/tracker.auto.js" data-site-id="${site}"
  data-canister-url="http://localhost:${CANISTER_PORT}" data-allow-localhost="true"
  data-auto-events="outbound,downloads"></script>
</head>
<body>
<a href="https://Docs.Example.org/a?b=1"><span>External documentation</span></a>
<a href="/files/Report%202026.PDF?x=1">Download report</a>
<script>document.addEventListener("click", (event) => event.preventDefault());</script>
</body>
</html>`;
}

// A page of 4 windows with a route button. `script` is the tracker file under test.
function renderEngagementHtml(site, script) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>Engagement</title>
<style>html { height: 100%; }</style>
<script defer src="/tracker/${script}" data-site-id="${site}"
  data-canister-url="http://localhost:${CANISTER_PORT}" data-allow-localhost="true"></script>
<script>
function newBody() {
  history.pushState({}, "", "/engagement/new");
  document.body.replaceWith(document.body.cloneNode(true));
}
function longer() {
  document.querySelector("div").style.height = "1000vh";
}
function shortPage() {
  document.querySelector("div").style.height = "50vh";
  document.documentElement.getBoundingClientRect();
  history.pushState({}, "", "/engagement/short");
}
</script>
</head>
<body style="margin:0">
<div style="height:400vh"><button onclick="history.pushState({}, '', '/engagement/next')">Next</button><button onclick="shortPage()">Short</button><button onclick="longer()">Longer</button><button onclick="newBody()">New body</button></div>
</body>
</html>`;
}

const probeServer = createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PROBE_PORT}`);

  if (req.method === "GET" && url.pathname === "/auto-events") {
    const site = url.searchParams.get("id") ?? "";
    if (!/^[a-z0-9-]+$/.test(site)) {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
      res.end("invalid query parameters");
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(renderAutoEventsHtml(site));
    return;
  }

  if (req.method === "GET" && url.pathname === "/engagement") {
    const site = url.searchParams.get("id") ?? "";
    const script = url.searchParams.get("script") ?? "";
    if (!/^[a-z0-9-]+$/.test(site) || !["tracker.js", "tracker.auto.js"].includes(script)) {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
      res.end("invalid query parameters");
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(renderEngagementHtml(site, script));
    return;
  }

  if (req.method === "GET" && url.pathname === "/send") {
    const id = url.searchParams.get("id") ?? "";
    if (!id) {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
      res.end("invalid query parameters");
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(renderSendHtml(id));
    return;
  }

  if (req.method === "GET" && url.pathname === "/beacon.js") {
    if (!existsSync(beaconBundlePath)) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("run `npm run build:probe -w tracker` first");
      return;
    }
    res.writeHead(200, { "content-type": TYPES[".js"] });
    res.end(readFileSync(beaconBundlePath));
    return;
  }

  if (req.method === "GET" && url.pathname === "/health") {
    res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
    res.end("ok");
    return;
  }

  if (req.method === "GET" && url.pathname === "/probe") {
    const policy = url.searchParams.get("policy") ?? "";
    const kind = url.searchParams.get("kind") ?? "";
    const id = url.searchParams.get("id") ?? "";
    if (!POLICIES.has(policy) || !KINDS.has(kind) || !id) {
      res.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
      res.end("invalid query parameters");
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(renderProbeHtml(policy, kind, id));
    return;
  }

  if (req.method === "GET" && url.pathname.startsWith("/tracker/")) {
    const file = lookupTrackerFile(url.pathname);
    if (!file) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("not found");
      return;
    }
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
    return;
  }

  res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  res.end("not found");
});

/** @type {Map<string, Array<{ method: string, url: string, origin: string | null, contentType: string | null, referer: string | null }>>} */
const logs = new Map();

const canisterServer = createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${CANISTER_PORT}`);

  if (req.method === "GET" && url.pathname === "/log") {
    const id = url.searchParams.get("id") ?? "";
    const entries = logs.get(id) ?? [];
    res.writeHead(200, {
      "content-type": "application/json; charset=utf-8",
      "access-control-allow-origin": "*",
    });
    res.end(JSON.stringify(entries));
    return;
  }

  const id = url.searchParams.get("id") ?? url.searchParams.get("site") ?? "";
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", () => {
    const entry = {
      body: Buffer.concat(chunks).toString("utf8"),
      method: req.method ?? "",
      url: req.url ?? "",
      origin: req.headers.origin ?? null,
      contentType: req.headers["content-type"] ?? null,
      referer: req.headers.referer ?? null,
    };
    const list = logs.get(id);
    if (list) list.push(entry);
    else logs.set(id, [entry]);

    res.writeHead(204, canisterCorsHeaders);
    res.end();
  });
});

probeServer.listen(PROBE_PORT, "127.0.0.1", () => {
  console.log(`probe server listening on http://127.0.0.1:${PROBE_PORT}`);
});

canisterServer.listen(CANISTER_PORT, "localhost", () => {
  console.log(`canister server listening on http://localhost:${CANISTER_PORT}`);
});
