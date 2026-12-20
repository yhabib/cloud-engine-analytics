// Serves a folder like the asset canister: existing files (including dir/index.html
// for dir/) win, then the first matching _redirects rule, then an optional 404.html.
// Usage: node serve.mjs <dir> [port]
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";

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

// Header rules of .ic-assets.json5 (strict JSON here). The file itself is never served.
const assetsConfigFile = join(root, ".ic-assets.json5");
function globToRegExp(glob) {
  let source = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      i++;
      if (glob[i + 1] === "/") {
        i++;
        source += "(?:.*/)?";
      } else source += ".*";
    } else if (c === "*") source += "[^/]*";
    else if (c === "?") source += "[^/]";
    else source += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${source}$`);
}
const headerRules = isFile(assetsConfigFile)
  ? JSON.parse(readFileSync(assetsConfigFile, "utf8")).map((rule) => ({
      match: globToRegExp(String(rule.match).replace(/^\//, "")),
      headers: rule.headers ?? {},
    }))
  : [];

// Rules of _headers, the header file of the static-site canister: a path pattern on its own line (one
// `*` at most, which also matches `/`), then indented `Name: value` lines. The file itself is never served.
const headersFile = join(root, "_headers");
const fileRules = [];
if (isFile(headersFile)) {
  for (const line of readFileSync(headersFile, "utf8").split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const last = fileRules.at(-1);
    const at = line.indexOf(":");
    if (/^\s/.test(line) && last && at > 0)
      last.headers[line.slice(0, at).trim().toLowerCase()] = line.slice(at + 1).trim();
    else {
      const source = line
        .trim()
        .split("*")
        .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"));
      fileRules.push({ match: new RegExp(`^${source.join(".*")}$`), headers: {} });
    }
  }
}

// The headers of _headers for a served file, matched on its path in the folder. The first Content-Type wins.
function fileHeadersFor(target) {
  const key = `/${relative(root, target).split(sep).join("/")}`;
  const headers = {};
  for (const rule of fileRules) {
    if (!rule.match.test(key)) continue;
    for (const [name, value] of Object.entries(rule.headers)) headers[name] ??= value;
  }
  return headers;
}

function headersFor(pathname, target) {
  const paths = [pathname.replace(/^\//, "")];
  if (target) paths.push(relative(root, target).split(sep).join("/"));
  const headers = {};
  for (const rule of headerRules) {
    if (paths.some((p) => rule.match.test(p))) Object.assign(headers, rule.headers);
  }
  return headers;
}

function lookup(pathname) {
  let path;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const file = resolve(join(root, path));
  if (file === redirectsFile || file === assetsConfigFile || file === headersFile) return null;
  if (file !== root && !file.startsWith(root + sep)) return null;
  if (path.endsWith("/")) return isFile(join(file, "index.html")) ? join(file, "index.html") : null;
  return isFile(file) ? file : null;
}

function serve(req, res) {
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
  const target = file ?? (isFile(notFoundFile) ? notFoundFile : null);
  const type = target ? (TYPES[extname(target)] ?? "application/octet-stream") : plainText;
  let body;
  if (req.method !== "HEAD") body = target ? readFileSync(target) : "not found";
  res.writeHead(status, {
    ...headersFor(pathname, target),
    "content-type": type,
    ...(target ? fileHeadersFor(target) : {}),
  });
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
