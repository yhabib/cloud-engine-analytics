#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

(cd tracker && npm ci && npm run build)
cd app
npm ci
npm test
npm run build
