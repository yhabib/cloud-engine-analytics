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
// PR #108, the first commit that stores `days` and `months` with `bounces` (no release tag).
const BOUNCES = "3bc7d65b6f5ca2cfb48e41bd436bb1ed1b826399";
const PRE_BOUNCES = "0cf43684f1bc6b80c1b12322d008da3e2f1c7abf";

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
  const versions = [{ name: "main", ref: "main" }];
  const tag = await lastTag();
  if (tag) versions.push({ name: "last-tag", ref: tag });
  versions.push({ name: "bounces", ref: BOUNCES });
  versions.push({ name: "pre-bounces", ref: PRE_BOUNCES });
  return versions;
}

const builds = new Map();

/** Downloads, extracts and builds a version once; returns the wasm path. */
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
