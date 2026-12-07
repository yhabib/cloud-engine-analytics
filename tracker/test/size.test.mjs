import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { expect, test } from "vitest";
import { AUTO_SIZE_LIMIT, SIZE_LIMIT } from "../scripts/size-limit.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

test("both built tracker scripts stay under their gzip limits", () => {
  execSync("npm run build", { cwd: root, stdio: "pipe" });
  const size = gzipSync(readFileSync(root + "dist/tracker.js")).length;
  expect(size, `tracker.js is ${size} bytes gzipped, limit is ${SIZE_LIMIT}`).toBeLessThan(SIZE_LIMIT);
  const autoSize = gzipSync(readFileSync(root + "dist/tracker.auto.js")).length;
  expect(autoSize, `tracker.auto.js is ${autoSize} bytes gzipped, limit is ${AUTO_SIZE_LIMIT}`).toBeLessThan(
    AUTO_SIZE_LIMIT,
  );
}, 60_000);
