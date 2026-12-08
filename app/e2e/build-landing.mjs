import { fileURLToPath } from "node:url";
import { build } from "../../landing/build.ts";

const stubApi = {
  name: "stub-api",
  setup(build) {
    build.onResolve({ filter: /^@cloud-engine-analytics\/shared\/api\.(js|ts)$/ }, () => ({
      path: fileURLToPath(new URL("./stub-api.ts", import.meta.url)),
    }));
  },
};

build(
  fileURLToPath(new URL("../../landing/dist-e2e", import.meta.url)),
  { ...process.env, ANALYTICS_CANISTER_ID: "rrkah-fqaaa-aaaaa-aaaaq-cai" },
  { plugins: [stubApi] },
).catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
