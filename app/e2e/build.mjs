import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "../build.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const stub = join(here, "stub-api.ts");

// Resolves every import of shared/api to the stub.
const plugin = {
  name: "stub-api",
  setup(b) {
    b.onResolve({ filter: /^@cloud-engine-analytics\/shared\/api\.(js|ts)$/ }, () => ({ path: stub }));
  },
};

export async function buildE2e() {
  await build(
    join(here, "../dist-e2e"),
    { ...process.env, ANALYTICS_CANISTER_ID: "rrkah-fqaaa-aaaaa-aaaaq-cai" },
    { plugins: [plugin] },
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildE2e().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
