#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

bash -n scripts/check-app-routes.sh

server_js='
const http = require("node:http");
const mode = process.argv[1];
const broken = mode === "broken";
const good = new Set(["/", "/site/?id=landing", "/settings/", "/sites", "/sites/landing", "/sites/landing?range=7d"]);
const server = http.createServer((req, res) => {
  const ok = good.has(req.url) && !(broken && (req.url.startsWith("/site/") || req.url.startsWith("/sites/"))) &&
    !(mode === "sites-landing-broken" && req.url === "/sites/landing");
  res.statusCode = ok ? 200 : 404;
  res.end(ok ? "<html></html>" : "not found");
});
server.listen(0, "127.0.0.1", () => console.log(server.address().port));
'

dir="$(mktemp -d)"
pid=""
cleanup() {
  [ -z "$pid" ] || kill "$pid" 2>/dev/null || true
  rm -rf "$dir"
}
trap cleanup EXIT

# Start the server in the given mode and set $port to its free port.
start() {
  [ -z "$pid" ] || kill "$pid" 2>/dev/null || true
  : > "$dir/port"
  node -e "$server_js" "$1" > "$dir/port" &
  pid=$!
  for _ in $(seq 100); do
    [ -s "$dir/port" ] && break
    sleep 0.1
  done
  port="$(head -n 1 "$dir/port")"
  [ -n "$port" ] || { echo "error: test server did not start" >&2; exit 1; }
}

run_check() {
  local status=0
  ROUTE_CHECK_TRIES=1 ROUTE_CHECK_WAIT=0 bash scripts/check-app-routes.sh "http://127.0.0.1:$port" || status=$?
  return "$status"
}

expect() {
  local want="$1" status=0
  run_check || status=$?
  if [ "$status" -ne "$want" ]; then
    echo "error: expected exit $want, got $status" >&2
    exit 1
  fi
}

start good
expect 0
start broken
expect 1
start sites-landing-broken
expect 1

status=0
bash scripts/check-app-routes.sh >/dev/null 2>&1 || status=$?
[ "$status" -eq 2 ] || { echo "error: expected exit 2 without argument, got $status" >&2; exit 1; }
echo "check-app-routes: ok"
