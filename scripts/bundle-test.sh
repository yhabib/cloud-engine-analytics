#!/usr/bin/env bash
# End-to-end test that an `icp project bundle` archive deploys and serves the app
# from an empty folder using only the icp CLI.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# The deploy job runs scripts/ci.sh with the production IDs set; the bundle must
# not carry them (the dashboard finds its backend via PUBLIC_CANISTER_ID:analytics).
unset ANALYTICS_CANISTER_ID APP_CANISTER_ID LANDING_CANISTER_ID

expected_version="$(node -p "require('./tracker/package.json').version")"
if [ -z "$expected_version" ]; then
  echo "error: could not read version from tracker/package.json" >&2
  exit 1
fi

tmp="$(mktemp -d)"
deploy_dir="$(mktemp -d)"
network_started=0

cleanup() {
  if [ "$network_started" -eq 1 ] && [ -d "$deploy_dir" ]; then
    (cd "$deploy_dir" && icp network stop) >/dev/null 2>&1 || true
  fi
  rm -rf "$tmp" "$deploy_dir"
}
trap cleanup EXIT

bundle="$tmp/build/cloud-engine-analytics.tar.gz"
mkdir -p "$tmp/build"
icp project bundle --output "$bundle"

tar -xzf "$bundle" -C "$deploy_dir"

found="$(find "$deploy_dir" \( -name '.git' -o -name 'node_modules' -o -name 'package.json' -o -name '*.mo' \) -print -quit)"
if [ -n "$found" ]; then
  echo "error: unpacked bundle contains unexpected repo file: $found" >&2
  exit 1
fi

cd "$deploy_dir"
network_started=1
icp network start -d
icp deploy

raw_version="$(icp canister call analytics version '()' --query)"
if [[ "$raw_version" =~ ^[[:space:]]*\(\"([^\"]+)\"\)[[:space:]]*$ ]]; then
  actual_version="${BASH_REMATCH[1]}"
else
  echo "error: unexpected version output from analytics canister: $raw_version" >&2
  exit 1
fi

if [ "$actual_version" != "$expected_version" ]; then
  echo "error: analytics version is $actual_version, expected $expected_version" >&2
  exit 1
fi
echo "ok: analytics version $actual_version"

base_url="http://app.local.localhost:8000"
tries=10
wait_seconds=2

for path in '/' '/tracker.js'; do
  url="${base_url}${path}"
  code=000
  attempt=1
  while :; do
    code="$(curl --silent --output /dev/null --write-out '%{http_code}' --max-time 15 "$url" || true)"
    [ "$code" = 200 ] && break
    [ "$attempt" -ge "$tries" ] && break
    attempt=$((attempt + 1))
    sleep "$wait_seconds"
  done
  if [ "$code" != 200 ]; then
    echo "error: $code $url" >&2
    exit 1
  fi
  echo "ok: $code $url"
done

echo "bundle deploy test passed"
