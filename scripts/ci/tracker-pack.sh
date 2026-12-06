#!/usr/bin/env bash
set -euo pipefail

# Run from the repo root. Checks the npm tarball of the tracker package.
cd "$(dirname "${BASH_SOURCE[0]}")/../.."

npm ci
npm run build:lib -w tracker

fail() {
  echo "tracker-pack: $*" >&2
  exit 1
}

json="$(cd tracker && npm pack --dry-run --json --ignore-scripts)"

PACK_JSON="$json" node -e '
const files = JSON.parse(process.env.PACK_JSON)[0].files.map((f) => f.path).sort();
const expected = ["LICENSE", "README.md", "lib/index.d.ts", "lib/index.js", "package.json"];
if (JSON.stringify(files) !== JSON.stringify(expected)) {
  console.error("tracker-pack: tarball files differ");
  console.error("expected: " + expected.join(", "));
  console.error("actual:   " + files.join(", "));
  process.exit(1);
}
'

cmp -s LICENSE tracker/LICENSE || fail "tracker/LICENSE differs from the root LICENSE"

node -e '
const p = JSON.parse(require("fs").readFileSync("tracker/package.json", "utf8"));
if ("engines" in p) {
  console.error("tracker-pack: tracker/package.json must not have engines");
  process.exit(1);
}
for (const k of ["description", "license", "repository", "homepage", "keywords", "sideEffects"]) {
  if (!(k in p)) {
    console.error("tracker-pack: tracker/package.json lacks " + k);
    process.exit(1);
  }
}
'

if grep -Eq '^[[:space:]]*import[[:space:]{*"'"'"']|\bimport\(|/// *<reference' tracker/lib/index.d.ts; then
  fail "tracker/lib/index.d.ts must not import or reference another file"
fi

echo "tracker-pack: ok"
