#!/usr/bin/env bash
# Builds the release files of a tag: the analytics and app WASMs, SHA256SUMS and
# notes.md (the CHANGELOG.md section of the version).
#
# Usage: bash scripts/release.sh <tag> <out-dir>
#        bash scripts/release.sh --check <tag>    (checks only: no build, no files)
#
# Fails if the "## Unreleased" section of CHANGELOG.md has any non-blank line;
# set RELEASE_ALLOW_UNRELEASED=1 to skip this check (used by scripts/ci/release.sh).
# RELEASE_CHANGELOG and RELEASE_PACKAGE_JSON override the files that are read
# (used by scripts/release-test.sh). When sourced, it only defines functions.
set -euo pipefail

fail() {
  echo "error: $*" >&2
  exit 1
}

# changelog_section <file> <version>: prints the body of the "## <version>"
# section. The heading is compared as a whole line (no regex), the body runs up
# to the next line starting with "## ", and leading and trailing blank lines are
# dropped. Prints nothing when the heading is missing.
changelog_section() {
  awk -v heading="## $2" '
    found && index($0, "## ") == 1 { exit }
    found { lines[++n] = $0; next }
    $0 == heading { found = 1 }
    END {
      first = 1
      while (first <= n && lines[first] ~ /^[[:space:]]*$/) first++
      while (n >= first && lines[n] ~ /^[[:space:]]*$/) n--
      for (i = first; i <= n; i++) print lines[i]
    }
  ' "$1"
}

# changelog_has_heading <file> <version>: succeeds when the heading line exists.
changelog_has_heading() {
  grep -Fxq -- "## $2" "$1"
}

# check_release <tag>: runs every check, sets RELEASE_VERSION and RELEASE_NOTES.
check_release() {
  local tag="$1" changelog="${RELEASE_CHANGELOG:-CHANGELOG.md}" package="${RELEASE_PACKAGE_JSON:-tracker/package.json}"
  [[ "$tag" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "the tag '$tag' must look like v1.2.3."
  [ -f "$package" ] || fail "$package not found."
  local version
  version="$(node -p "require(require('path').resolve(process.argv[1])).version" "$package" 2>/dev/null)" ||
    fail "cannot read the version of $package."
  [ "$tag" = "v$version" ] || fail "the tag $tag does not match the version $version of $package."
  [ -f "$changelog" ] || fail "$changelog not found."
  changelog_has_heading "$changelog" "${tag#v}" || fail "$changelog has no '## ${tag#v}' section."
  RELEASE_VERSION="${tag#v}"
  RELEASE_NOTES="$(changelog_section "$changelog" "$RELEASE_VERSION")"
  printf '%s\n' "$RELEASE_NOTES" | grep -q '^- ' || fail "the '## $RELEASE_VERSION' section of $changelog has no '- ' line."
  if [ "${RELEASE_ALLOW_UNRELEASED:-}" != "1" ]; then
    local unreleased
    unreleased="$(changelog_section "$changelog" Unreleased)"
    [ -z "$unreleased" ] ||
      fail "the '## Unreleased' section of $changelog has entries; move them into '## $RELEASE_VERSION' before tagging $tag."
  fi
}

# stage_wasm <canister> <out-dir>: copies the built artifact of icp build under
# its agreed name, chosen from the file's magic bytes. Fails when it is missing
# or is neither a WASM nor a gzip file.
stage_wasm() {
  local name="$1" out="$2" magic ext src
  src=".icp/cache/artifacts/$name"
  [ -s "$src" ] || fail "the build of $name left no file at .icp/cache/artifacts/$name (did the icp-cli layout change?)."
  magic="$(head -c 4 "$src" | od -An -tx1 | tr -d ' \n')"
  case "$magic" in
    0061736d) ext="wasm" ;;
    1f8b*) ext="wasm.gz" ;;
    *) fail "$src is neither a WASM nor a gzip file." ;;
  esac
  cp "$src" "$out/$name.$ext"
  echo "$name.$ext"
}

main() {
  local caller="$PWD"
  cd "$(dirname "${BASH_SOURCE[0]}")/.."

  if [ "${1:-}" = "--check" ]; then
    [ "$#" -eq 2 ] || fail "usage: bash scripts/release.sh --check <tag>"
    check_release "$2"
    echo "release checks passed for $2"
    exit 0
  fi
  [ "$#" -eq 2 ] || fail "usage: bash scripts/release.sh <tag> <out-dir>"
  local tag="$1" out="$2"
  [ -n "$out" ] || fail "the out-dir is empty."
  check_release "$tag"

  # Resolve before the build; the out-dir may be relative to the caller.
  case "$out" in /*) ;; *) out="$caller/$out" ;; esac

  rm -f .icp/cache/artifacts/analytics .icp/cache/artifacts/app
  icp build analytics app >&2

  mkdir -p "$out"
  local files=() f
  for f in analytics app; do
    files+=("$(stage_wasm "$f" "$out")")
  done
  (cd "$out" && sha256sum "${files[@]}" > SHA256SUMS)
  printf '%s\n' "$RELEASE_NOTES" > "$out/notes.md"
  (cd "$out" && sha256sum -c SHA256SUMS >&2)
  echo "release $tag written to $out"
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  main "$@"
fi
