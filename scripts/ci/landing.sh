#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

(cd tracker && npm ci && npm run build)
cd landing
npm ci
log="$(mktemp)"
trap 'rm -f "$log"' EXIT
npm run coverage 2>&1 | tee "$log"
line="$(awk -F'|' '/^[^|]*all files[[:space:]]*\|/ {
  for (i = 2; i <= 4; i++) gsub(/[[:space:]]/, "", $i)
  printf "lines %s%% branches %s%% functions %s%%", $2, $3, $4
}' "$log")"
if [ -n "$line" ]; then
  line="landing coverage: $line"
  echo "$line"
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
    echo "$line" >>"$GITHUB_STEP_SUMMARY"
  fi
else
  echo "warning: no 'all files' row in the landing coverage report" >&2
fi
npm run build
