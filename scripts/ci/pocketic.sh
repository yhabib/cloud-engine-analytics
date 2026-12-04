set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../../canister/pic"

npm ci
npm test
