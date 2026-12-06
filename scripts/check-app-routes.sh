#!/usr/bin/env bash
# Request the app routes (/, /site/, /settings/ and the old /sites addresses) after a deploy and fail when one does not answer 200.
# Usage: check-app-routes.sh <base-url>
# ROUTE_CHECK_TRIES (default 5) and ROUTE_CHECK_WAIT (default 10 seconds)
# allow for the time a new asset certificate takes to spread.
set -euo pipefail

if [ "$#" -lt 1 ] || [ -z "$1" ]; then
  echo "usage: check-app-routes.sh <base-url>" >&2
  exit 2
fi

base="${1%/}"
tries="${ROUTE_CHECK_TRIES:-5}"
wait_seconds="${ROUTE_CHECK_WAIT:-10}"
failed=0

for path in '/' '/site/?id=landing' '/settings/' '/sites' '/sites/landing' '/sites/landing?range=7d'; do
  url="${base}${path}"
  code=000
  attempt=1
  while :; do
    code="$(curl --silent --output /dev/null --write-out '%{http_code}' --max-time 30 -H 'Accept: text/html' "$url" || true)"
    [ "$code" = 200 ] && break
    [ "$attempt" -ge "$tries" ] && break
    attempt=$((attempt + 1))
    sleep "$wait_seconds"
  done
  if [ "$code" = 200 ]; then
    echo "ok $code $url"
  else
    echo "error: $code $url"
    failed=1
  fi
done

exit "$failed"
