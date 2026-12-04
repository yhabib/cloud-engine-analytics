#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

bash -n scripts/deploy.sh
(cd tracker && npm ci && npm run build)
cd app
npm ci
npm test
npm run build
npm run size
