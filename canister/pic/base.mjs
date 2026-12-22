// The released versions of the analytics canister that HEAD must upgrade from.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { buildWasm } from "./setup.mjs";

const run = promisify(execFile);
const here = dirname(fileURLToPath(import.meta.url));
const baseDir = join(here, "dist", "base");
const REPO = "https://github.com/yhabib/cloud-engine-analytics";
// The merge commit of the one-time migration (it dropped the legacy stable vars) on main. This build
// is the production layout after the migration and still has `with migration`, so HEAD must upgrade from it.
// Builds from before it still have the legacy vars and cannot upgrade without the migration.
export const MIGRATION = "7585f3fbe528deb8625824a57a5997327272743f";

const semver = (tag) =>
  tag
    .slice(1)
    .split(/[.-]/)
    .slice(0, 3)
    .map((n) => Number(n) || 0);
const compare = (a, b) => {
  const [x, y] = [semver(a), semver(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
};

async function lastTag() {
  const { stdout } = await run("git", ["ls-remote", "--tags", "--refs", REPO]);
  const tags = stdout
    .split("\n")
    .map((l) => l.split("refs/tags/")[1]?.trim())
    .filter((t) => t && /^v\d+(\.\d+)*/.test(t));
  tags.sort(compare);
  return tags.at(-1);
}

const safeName = (s) => s.replace(/[^A-Za-z0-9._-]/g, "_");

/** The versions to upgrade from: [{ name, ref }]. */
export async function baseVersions() {
  const only = process.env.CEA_UPGRADE_FROM;
  if (only) return [{ name: safeName(only), ref: only }];
  const versions = [
    { name: "migration", ref: MIGRATION },
    { name: "main", ref: "main" },
  ];
  const tag = await lastTag();
  if (tag) versions.push({ name: "last-tag", ref: tag });
  return versions;
}

const builds = new Map();

/**
 * Downloads, extracts and builds a version once; returns the wasm path. Only one test file may call
 * it: two processes would write the same folder.
 */
export function baseWasm(version) {
  const key = version.name;
  if (!builds.has(key)) builds.set(key, build(version));
  return builds.get(key);
}

async function build({ name, ref }) {
  const wasm = join(baseDir, `${name}.wasm`);
  const src = join(baseDir, name);
  if (existsSync(wasm)) return wasm;
  rmSync(src, { recursive: true, force: true });
  mkdirSync(src, { recursive: true });
  const res = await fetch(`https://codeload.github.com/yhabib/cloud-engine-analytics/tar.gz/${ref}`);
  if (!res.ok) throw new Error(`download of ${ref} failed: ${res.status}`);
  const archive = join(baseDir, `${name}.tar.gz`);
  writeFileSync(archive, Buffer.from(await res.arrayBuffer()));
  await run("tar", [
    "-xzf",
    archive,
    "-C",
    src,
    "--strip-components=1",
    "--wildcards",
    // only canister/: tests of old versions (also canister/pic) must not be found by node --test
    "--exclude=*/canister/pic",
    "*/canister",
  ]);
  rmSync(archive, { force: true });
  return buildWasm(join(src, "canister"), wasm);
}
