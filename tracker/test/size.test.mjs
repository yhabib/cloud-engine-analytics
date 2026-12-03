import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { expect, test } from "vitest";

const LIMIT = 1536;
const root = fileURLToPath(new URL("..", import.meta.url));

test(
  "built tracker.js stays under 1.5 kB gzipped",
  () => {
    execSync("npm run build", { cwd: root, stdio: "pipe" });
    const size = gzipSync(readFileSync(root + "dist/tracker.js")).length;
    expect(size, `tracker.js is ${size} bytes gzipped, limit is ${LIMIT}`).toBeLessThan(LIMIT);
  },
  60_000,
);
