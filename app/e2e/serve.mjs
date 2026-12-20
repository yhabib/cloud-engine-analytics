// Serves a folder like the asset canister: existing files (including dir/index.html
// for dir/) win, then the first matching _redirects rule, then an optional 404.html.
// Usage: node serve.mjs <dir> [port]
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";
import { headersFor, parseHeaders } from "./headers.mjs";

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
const plainText = "text/plain; charset=utf-8";
const isFile = (p) => existsSync(p) && statSync(p).isFile();
const notFoundFile = join(root, "404.html");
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

// Header rules of _headers. They match the served file, as in the canister. The file itself is never served.
const headersFile = join(root, "_headers");
const headerRules = isFile(headersFile) ? parseHeaders(readFileSync(headersFile, "utf8")) : [];
const assetKey = (file) => `/${relative(root, file).split(sep).join("/")}`;

function lookup(pathname) {
  let path;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const file = resolve(join(root, path));
  if (file === redirectsFile || file === headersFile) return null;
  if (file !== root && !file.startsWith(root + sep)) return null;
  if (path.endsWith("/")) return isFile(join(file, "index.html")) ? join(file, "index.html") : null;
  return isFile(file) ? file : null;
}

function serve(req, res) {
  const { pathname, search } = new URL(req.url ?? "/", "http://localhost");
  let file = lookup(pathname);
  if (!file && pathname !== "/_redirects" && pathname !== "/_headers") {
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
  const target = file ?? (isFile(notFoundFile) ? notFoundFile : null);
  const type = target ? (TYPES[extname(target)] ?? "application/octet-stream") : plainText;
  let body;
  if (req.method !== "HEAD") body = target ? readFileSync(target) : "not found";
  const headers = target ? headersFor(headerRules, assetKey(target)) : {};
  // A Content-Type of _headers sets the type of the file, as in the canister (for a file with no extension).
  res.writeHead(status, { ...headers, "content-type": headers["content-type"] ?? type });
  res.end(body);
}

const server = createServer((req, res) => {
  try {
    serve(req, res);
  } catch (error) {
    console.error(error);
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.writeHead(500, { "content-type": plainText });
    res.end(req.method === "HEAD" ? undefined : "internal server error");
  }
});
server.listen(port, "127.0.0.1", () => console.log(`serving ${root} on http://127.0.0.1:${server.address().port}`));
