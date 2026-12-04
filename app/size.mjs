import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

export const LIMITS = { "dashboard.js": 184320, "styles.css": 8192 };

export function checkSizes(dir) {
  return Object.entries(LIMITS).map(([file, limit]) => {
    let bytes;
    try {
      bytes = readFileSync(join(dir, file));
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      throw new Error(`${file} not found in ${dir}: run \`npm run build\` first`);
    }
    const size = gzipSync(bytes).length;
    return { file, size, limit, ok: size < limit };
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const results = checkSizes(fileURLToPath(new URL("./dist", import.meta.url)));
    for (const { file, size, limit } of results) {
      console.log(`${file}: ${size} bytes gzipped (limit ${limit})`);
    }
    for (const { file, ok } of results) {
      if (!ok) {
        console.error(`${file} is too large`);
        process.exitCode = 1;
      }
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
