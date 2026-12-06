// Serves a folder like the asset canister: the exact file, dir/ gives dir/index.html,
// else 404 with 404.html. No fallback to /index.html. Usage: node serve.mjs <dir> [port]
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".json": "application/json",
};

const root = resolve(process.argv[2] ?? "dist-e2e");
const port = Number(process.argv[3] ?? process.env.PORT ?? 4173);
const isFile = (p) => existsSync(p) && statSync(p).isFile();

function lookup(pathname) {
  let path;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const file = resolve(join(root, path));
  if (file !== root && !file.startsWith(root + sep)) return null;
  if (path.endsWith("/")) return isFile(join(file, "index.html")) ? join(file, "index.html") : null;
  return isFile(file) ? file : null;
}

createServer((req, res) => {
  const file = lookup(new URL(req.url ?? "/", "http://localhost").pathname);
  const status = file ? 200 : 404;
  const target = file ?? join(root, "404.html");
  res.writeHead(status, { "content-type": TYPES[extname(target)] ?? "application/octet-stream" });
  res.end(req.method === "HEAD" ? undefined : readFileSync(target));
}).listen(port, "127.0.0.1", () => console.log(`serving ${root} on http://127.0.0.1:${port}`));
