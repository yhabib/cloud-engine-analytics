// Serves a folder like the asset canister: existing files (including dir/index.html
// for dir/) win, then the first matching _redirects rule, then 404.html.
// Usage: node serve.mjs <dir> [port]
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
const redirectsFile = join(root, "_redirects");
const redirects = isFile(redirectsFile)
  ? readFileSync(redirectsFile, "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => {
        const [from, to, status = "301"] = line.split(/\s+/);
        return { from, to, status: Number(status) };
      })
  : [];

function lookup(pathname) {
  let path;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const file = resolve(join(root, path));
  if (file === redirectsFile) return null;
  if (file !== root && !file.startsWith(root + sep)) return null;
  if (path.endsWith("/")) return isFile(join(file, "index.html")) ? join(file, "index.html") : null;
  return isFile(file) ? file : null;
}

createServer((req, res) => {
  const { pathname, search } = new URL(req.url ?? "/", "http://localhost");
  let file = lookup(pathname);
  if (!file && pathname !== "/_redirects") {
    const rule = redirects.find(({ from }) =>
      from.endsWith("/*") ? pathname.startsWith(from.slice(0, -1)) : pathname === from,
    );
    if (rule?.status === 200) {
      file = lookup(rule.to);
    } else if (rule?.status === 301 || rule?.status === 302) {
      res.writeHead(rule.status, { location: rule.to + search });
      res.end();
      return;
    }
  }
  const status = file ? 200 : 404;
  const target = file ?? join(root, "404.html");
  res.writeHead(status, { "content-type": TYPES[extname(target)] ?? "application/octet-stream" });
  res.end(req.method === "HEAD" ? undefined : readFileSync(target));
}).listen(port, "127.0.0.1", () => console.log(`serving ${root} on http://127.0.0.1:${port}`));
