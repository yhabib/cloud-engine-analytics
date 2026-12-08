#!/usr/bin/env bash
# Builds the icp project bundle and deploys it to a local network; one of the slow checks.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

# scripts/ci.sh runs checks in C-locale order, so bundle.sh runs before canister.sh
# where `mops install` normally happens.
(cd canister && mops install)

bash scripts/bundle-test.sh
