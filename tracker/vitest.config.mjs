import { defineConfig } from "vitest/config";

// The same constant as in the build scripts of package.json.
export default defineConfig({ define: { ENGAGEMENT: "false" } });
