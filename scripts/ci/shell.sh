#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

# Must stay fast: no build, no npm.

if ! command -v shellcheck >/dev/null 2>&1; then
  echo "shellcheck is not installed" >&2
  exit 1
fi

mapfile -t files < <(find scripts -type f -name '*.sh' | LC_ALL=C sort)

shellcheck --version | grep '^version:'
shellcheck -x "${files[@]}"
