#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

bash -n scripts/deploy.sh
npm ci
npm run check
