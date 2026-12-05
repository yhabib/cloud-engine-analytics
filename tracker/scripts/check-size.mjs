import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

import { SIZE_LIMIT } from "./size-limit.mjs";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));

let files;
try {
  files = readdirSync(dist);
} catch {
  console.error("dist/ not found: run `npm run build` first");
  process.exit(1);
}
if (files.length !== 1 || files[0] !== "tracker.js") {
  console.error(`dist/ must contain only tracker.js, found: ${files.join(", ") || "nothing"}`);
  process.exit(1);
}
const size = gzipSync(readFileSync(dist + "tracker.js")).length;
console.log(`tracker.js: ${size} bytes gzipped (limit ${SIZE_LIMIT})`);
if (size >= SIZE_LIMIT) {
  console.error("tracker.js is too large");
  process.exit(1);
}
