import { readdirSync, readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

import { AUTO_SIZE_LIMIT, SIZE_LIMIT } from "./size-limit.mjs";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const limits = { "tracker.js": SIZE_LIMIT, "tracker.auto.js": AUTO_SIZE_LIMIT };

let files;
try {
  files = readdirSync(dist);
} catch {
  console.error("dist/ not found: run `npm run build` first");
  process.exit(1);
}
if (files.length !== 2 || !Object.keys(limits).every((file) => files.includes(file))) {
  console.error(`dist/ must contain only tracker.js and tracker.auto.js, found: ${files.join(", ") || "nothing"}`);
  process.exit(1);
}
for (const [file, limit] of Object.entries(limits)) {
  const size = gzipSync(readFileSync(dist + file)).length;
  console.log(`${file}: ${size} bytes gzipped (limit ${limit})`);
  if (size >= limit) {
    console.error(`${file} is too large`);
    process.exitCode = 1;
  }
}
