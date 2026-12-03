#!/usr/bin/env bash
set -euo pipefail

# Run from the repo root, whatever the current directory is.
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Sorted in the C locale so the order is the same everywhere.
export LC_ALL=C
shopt -s nullglob
checks=(scripts/ci/*.sh)

if [ "${#checks[@]}" -eq 0 ]; then
  echo "No checks in scripts/ci/ yet."
  exit 0
fi

for check in "${checks[@]}"; do
  echo "==> $check"
  bash "$check"
done
