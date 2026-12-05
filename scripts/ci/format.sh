#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

npm ci
npm run format:check || {
  echo "files are not formatted: run npm ci && npm run format in the repo root" >&2
  exit 1
}
