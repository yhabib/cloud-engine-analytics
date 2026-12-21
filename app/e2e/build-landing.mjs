import { fileURLToPath } from "node:url";
import { build } from "../../landing/build.ts";

const stubApi = {
  name: "stub-api",
  setup(build) {
    const stub = () => ({ path: fileURLToPath(new URL("./stub-api.ts", import.meta.url)) });
    build.onResolve({ filter: /^@cloud-engine-analytics\/shared\/api\.(js|ts)$/ }, stub);
    // The hero panel of the landing page has its own small client.
    build.onResolve({ filter: /^\.\/query\.ts$/ }, (args) =>
      /[\\/]landing[\\/]preview$/.test(args.resolveDir) ? stub() : null,
    );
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
