import { defineConfig, devices } from "@playwright/test";

const port = 4173;
declare const process: { env: Record<string, string | undefined> };

export default defineConfig({
  testDir: "e2e",
  testMatch: "**/*.spec.ts",
  outputDir: "test-results",
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // The GitHub runner has 4 cores and does nothing else during the tests. Another machine keeps the default, half of its cores.
  workers: process.env.GITHUB_ACTIONS ? 3 : undefined,
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    // A trace takes about 40% of the CPU time of a test, and the ci workflow does not upload it.
    trace: process.env.GITHUB_ACTIONS ? "off" : "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: `node e2e/serve.mjs dist-e2e ${port}`,
      url: `http://127.0.0.1:${port}/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "node e2e/serve.mjs ../landing/dist 4174",
      url: "http://127.0.0.1:4174/",
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "node e2e/serve.mjs ../landing/dist-e2e 4175",
      url: "http://127.0.0.1:4175/",
      reuseExistingServer: !process.env.CI,
    },
  ],
});
