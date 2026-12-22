#!/usr/bin/env bash
# Runs the checks of scripts/ci/ one after the other and stops at the first one that fails.
#
#   bash scripts/ci.sh                 every check
#   bash scripts/ci.sh --only a,b      only the checks a and b
#   bash scripts/ci.sh --except a,b    every check but a and b
#
# A name is the file name without `.sh`. A bad selection exits with 2 and runs nothing.
set -euo pipefail

# Run from the repo root, whatever the current directory is.
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Sorted in the C locale so the order is the same everywhere.
export LC_ALL=C
shopt -s nullglob
names=()
for file in scripts/ci/*.sh; do
  name="${file##*/}"
  names+=("${name%.sh}")
done

usage_error() {
  echo "error: $1" >&2
  echo "usage: bash scripts/ci.sh [--only <name>,... | --except <name>,...]" >&2
  echo "valid names: ${names[*]}" >&2
  exit 2
}

mode=""
list=""
while [ "$#" -gt 0 ]; do
  case "$1" in
    --only | --except)
      [ -z "$mode" ] || usage_error "use one --only or one --except"
      [ -n "${2:-}" ] || usage_error "$1 needs a list of names"
      mode="$1"
      list="$2"
      shift 2
      ;;
    *) usage_error "unknown argument: $1" ;;
  esac
done

if [ "${#names[@]}" -eq 0 ] && [ -z "$mode" ]; then
  echo "No checks in scripts/ci/ yet."
  exit 0
fi

rest="$list"
while [ -n "$mode" ]; do
  wanted="${rest%%,*}"
  found=""
  for name in "${names[@]}"; do
    [ "$name" != "$wanted" ] || found=1
  done
  [ -n "$found" ] || usage_error "unknown check: '$wanted'"
  [ "$rest" != "$wanted" ] || break
  rest="${rest#*,}"
done

checks=()
for name in "${names[@]}"; do
  listed=""
  case ",$list," in *",$name,"*) listed=1 ;; esac
  case "$mode" in
    --only) [ -n "$listed" ] || continue ;;
    --except) [ -z "$listed" ] || continue ;;
  esac
  checks+=("$name")
done
[ "${#checks[@]}" -gt 0 ] || usage_error "the selection leaves no check to run"

times=()
status=0
for name in "${checks[@]}"; do
  echo "==> scripts/ci/$name.sh"
  start="$SECONDS"
  result="ok"
  bash "scripts/ci/$name.sh" || { status=$?; result="FAILED"; }
  times+=("$(printf '%-20s %5d s  %s' "$name" "$((SECONDS - start))" "$result")")
  [ "$status" -eq 0 ] || break
done

echo
printf '%s\n' "${times[@]}"
exit "$status"
