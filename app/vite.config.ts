import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CANISTER_ID_PATTERN } from "@cloud-engine-analytics/shared/canister-id-pattern.ts";
import { fontsDir } from "@cloud-engine-analytics/shared/paths.mjs";
import preact from "@preact/preset-vite";
import type { Plugin } from "vite";
import { agentManifest } from "./src/lib/agent-manifest.ts";
import { defineConfig } from "vitest/config";

const here = dirname(fileURLToPath(import.meta.url));
const trackerFiles = ["tracker.js", "tracker.auto.js"];
const trackerDist = resolve(here, "../tracker/dist");
const iconFile = resolve(here, "../design/icon.svg");
const GITHUB_URL = "https://github.com/yhabib/cloud-engine-analytics";
const E2E_CANISTER_ID = "rrkah-fqaaa-aaaaa-aaaaq-cai";

function canisterId(value: string | undefined): string {
  const id = typeof value === "string" ? value.trim() : "";
  return CANISTER_ID_PATTERN.test(id) ? id : "";
}

function docsUrl(env: NodeJS.ProcessEnv): string {
  const id = canisterId(env.LANDING_CANISTER_ID);
  return id ? `https://${id}.icp.net/docs/index.html` : `${GITHUB_URL}#readme`;
}

function htmlPlaceholdersPlugin(env: NodeJS.ProcessEnv): Plugin {
  return {
    name: "app-html-placeholders",
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        return html
          .replaceAll("%ANALYTICS_ID%", () => canisterId(env.ANALYTICS_CANISTER_ID))
          .replaceAll("%DOCS_URL%", () => docsUrl(env));
      },
    },
  };
}

function copyAssetsPlugin(env: NodeJS.ProcessEnv): Plugin {
  let outDir = join(here, "dist");
  return {
    name: "app-copy-assets",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    buildStart() {
      for (const file of trackerFiles) {
        if (!existsSync(join(trackerDist, file))) {
          throw new Error(
            `tracker/dist/${file} not found: run \`npm ci && npm run build -w tracker\` in the repo root first.`,
          );
        }
      }
    },
    writeBundle() {
      mkdirSync(join(outDir, "fonts"), { recursive: true });
      for (const f of readdirSync(fontsDir).filter((file) => file.endsWith(".woff2"))) {
        cpSync(join(fontsDir, f), join(outDir, "fonts", f));
      }
      cpSync(iconFile, join(outDir, "icon.svg"));
      for (const file of trackerFiles) cpSync(join(trackerDist, file), join(outDir, file));
      const manifest = agentManifest(canisterId(env.ANALYTICS_CANISTER_ID), env.AGENT_MANIFEST);
      if (manifest) {
        mkdirSync(join(outDir, ".well-known"), { recursive: true });
        writeFileSync(join(outDir, ".well-known/ic-architecture"), manifest);
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const isE2e = mode === "e2e";
  const env: NodeJS.ProcessEnv = isE2e ? { ...process.env, ANALYTICS_CANISTER_ID: E2E_CANISTER_ID } : process.env;
  const { version } = JSON.parse(readFileSync(join(here, "../tracker/package.json"), "utf8"));

  return {
    root: here,
    define: { __APP_VERSION__: JSON.stringify(version) },
    plugins: [preact(), htmlPlaceholdersPlugin(env), copyAssetsPlugin(env)],
    resolve: {
      alias: isE2e
        ? [{ find: /^@cloud-engine-analytics\/shared\/api\.(js|ts)$/, replacement: join(here, "e2e/stub-api.ts") }]
        : [],
    },
    build: {
      outDir: isE2e ? "dist-e2e" : "dist",
      emptyOutDir: true,
      rollupOptions: {
        input: {
          index: join(here, "index.html"),
          site: join(here, "site/index.html"),
          settings: join(here, "settings/index.html"),
          404: join(here, "404.html"),
        },
      },
    },
    test: {
      include: ["src/**/*.test.ts"],
      environment: "node",
      passWithNoTests: true,
    },
  };
});
