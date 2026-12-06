import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CANISTER_ID_PATTERN } from "@cloud-engine-analytics/shared/canister-id-pattern.ts";
import { fontsDir } from "@cloud-engine-analytics/shared/paths.mjs";
import { applyShell, GITHUB_URL } from "@cloud-engine-analytics/shared/shell.mjs";
import preact from "@preact/preset-vite";
import type { Plugin } from "vite";
import { defineConfig } from "vitest/config";

const here = dirname(fileURLToPath(import.meta.url));
const trackerFile = resolve(here, "../tracker/dist/tracker.js");
const iconFile = resolve(here, "../design/icon.svg");
const E2E_CANISTER_ID = "rrkah-fqaaa-aaaaa-aaaaq-cai";

function canisterId(value: string | undefined): string {
  const id = typeof value === "string" ? value.trim() : "";
  return CANISTER_ID_PATTERN.test(id) ? id : "";
}

function docsUrl(env: NodeJS.ProcessEnv): string {
  const id = canisterId(env.LANDING_CANISTER_ID);
  return id ? `https://${id}.icp.net/docs/index.html` : `${GITHUB_URL}#readme`;
}

function htmlShellPlugin(env: NodeJS.ProcessEnv): Plugin {
  return {
    name: "app-html-shell",
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        const links = { home: "/", dashboard: "/", settings: "/settings/", docs: docsUrl(env) };
        return applyShell(html, links)
          .replaceAll("%ANALYTICS_ID%", () => canisterId(env.ANALYTICS_CANISTER_ID))
          .replaceAll("%DOCS_URL%", () => links.docs);
      },
    },
  };
}

function copyAssetsPlugin(): Plugin {
  let outDir = join(here, "dist");
  return {
    name: "app-copy-assets",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    buildStart() {
      if (!existsSync(trackerFile)) {
        throw new Error(
          "tracker/dist/tracker.js not found: run `npm ci && npm run build -w tracker` in the repo root first.",
        );
      }
    },
    closeBundle() {
      mkdirSync(join(outDir, "fonts"), { recursive: true });
      for (const f of readdirSync(fontsDir).filter((file) => file.endsWith(".woff2"))) {
        cpSync(join(fontsDir, f), join(outDir, "fonts", f));
      }
      cpSync(iconFile, join(outDir, "icon.svg"));
      cpSync(trackerFile, join(outDir, "tracker.js"));
    },
  };
}

export default defineConfig(({ mode }) => {
  const isE2e = mode === "e2e";
  const env: NodeJS.ProcessEnv = isE2e ? { ...process.env, ANALYTICS_CANISTER_ID: E2E_CANISTER_ID } : process.env;

  return {
    root: here,
    plugins: [preact(), htmlShellPlugin(env), copyAssetsPlugin()],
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
          sites: join(here, "sites/index.html"),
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
