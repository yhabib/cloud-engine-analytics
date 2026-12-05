#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

npm ci
npm run build -w tracker
cd landing
npm run typecheck
npm test
npm run build
