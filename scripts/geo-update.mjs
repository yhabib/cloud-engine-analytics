#!/usr/bin/env node
// Converts the DB-IP "IP to Country Lite" CSV to the GEO1 table and uploads it to the analytics canister.
// Node.js built-in modules only. See "Countries from IP" in README.md.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";

const MAX_TABLE_BYTES = 16_777_216;
const MAX_V4 = 0xffffffffn;
const MAX_V64 = 0xffffffffffffffffn;

const HELP = `Usage: node scripts/geo-update.mjs [--month YYYY-MM | --file <path>] [options]

Converts the DB-IP "IP to Country Lite" CSV to the GEO1 table and uploads it to the canister
with geo_begin, geo_chunk (at most 1 MiB each), geo_commit and geo_info.

  --month YYYY-MM       download dbip-country-lite-YYYY-MM.csv.gz (default: the current UTC month)
  --file <path>         read a local .csv or .csv.gz instead (the version is --month, else taken from
                        a file name with dbip-country-lite-YYYY-MM)
  --canister <name>     canister name or id (default: analytics)
  --environment <name>  icp environment (default: ic)
  --identity <name>     icp identity
  --out <path>          also write the binary table to this path
  --dry-run             convert and print the counts, make no icp call
  --help                show this text

The upload calls must be made with an owner identity of the canister ("not an owner" otherwise).
Data: IP Geolocation by DB-IP (https://db-ip.com), CC BY 4.0.
`;

function parseV4(text) {
  const parts = text.split(".");
  if (parts.length !== 4) return null;
  let n = 0n;
  for (const p of parts) {
    if (!/^(0|[1-9][0-9]{0,2})$/.test(p) || Number(p) > 255) return null;
    n = (n << 8n) | BigInt(p);
  }
  return n;
}

// Returns the 128-bit value of an IPv6 address, or null.
function parseV6(text) {
  let s = text;
  if (s.includes(".")) {
    const colon = s.lastIndexOf(":");
    const v4 = parseV4(s.slice(colon + 1));
    if (v4 === null) return null;
    s = `${s.slice(0, colon + 1)}${(v4 >> 16n).toString(16)}:${(v4 & 0xffffn).toString(16)}`;
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const groups = (h) => (h === "" ? [] : h.split(":"));
  const head = groups(halves[0]);
  const tail = halves.length === 2 ? groups(halves[1]) : [];
  const all = [...head, ...tail];
  if (all.some((g) => !/^[0-9a-fA-F]{1,4}$/.test(g))) return null;
  if (halves.length === 1 ? head.length !== 8 : all.length > 7) return null;
  const fill = halves.length === 2 ? 8 - all.length : 0;
  const full = [...head, ...Array(fill).fill("0"), ...tail];
  let n = 0n;
  for (const g of full) n = (n << 16n) | BigInt(`0x${g}`);
  return n;
}

function parseRow(line, lineNo) {
  const cols = line.split(",");
  if (cols.length < 3) throw new Error(`line ${lineNo}: expected start,end,country`);
  const start = cols[0].trim();
  const end = cols[1].trim();
  const v6 = start.includes(":");
  const parse = v6 ? parseV6 : parseV4;
  const a = parse(start);
  const b = parse(end);
  if (a === null) throw new Error(`line ${lineNo}: invalid address "${start}"`);
  if (b === null) throw new Error(`line ${lineNo}: invalid address "${end}"`);
  if (b < a) throw new Error(`line ${lineNo}: end is before start`);
  let country = cols[2].trim().replace(/^"|"$/g, "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) country = "ZZ";
  return v6 ? { v6, sort: a, key: a >> 64n, end: b >> 64n, country } : { v6, sort: a, key: a, end: b, country };
}

// Records [start, country] of one family, as described in the GEO1 rules.
function walk(rows, max) {
  if (rows.length === 0) return [];
  rows.sort((x, y) => (x.sort < y.sort ? -1 : x.sort > y.sort ? 1 : 0));
  const out = [];
  let next = 0n;
  for (const r of rows) {
    const s = r.key > next ? r.key : next;
    if (s > r.end) continue;
    if (r.key > next) out.push([next, "ZZ"]);
    out.push([s, r.country]);
    next = r.end + 1n;
  }
  if (next <= max) out.push([next, "ZZ"]);
  const joined = [];
  for (const rec of out) {
    if (joined.length > 0 && joined[joined.length - 1][1] === rec[1]) continue;
    joined.push(rec);
  }
  return joined;
}

export function convert(csvText) {
  const v4 = [];
  const v6 = [];
  const lines = csvText.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\r$/, "");
    if (line.trim() === "") continue;
    const row = parseRow(line, i + 1);
    (row.v6 ? v6 : v4).push(row);
  }
  const r4 = walk(v4, MAX_V4);
  const r6 = walk(v6, MAX_V64);
  const size = 12 + 6 * r4.length + 10 * r6.length;
  if (size > MAX_TABLE_BYTES) throw new Error(`table is ${size} bytes, over ${MAX_TABLE_BYTES}`);
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  out.set([0x47, 0x45, 0x4f, 0x31], 0);
  view.setUint32(4, r4.length);
  view.setUint32(8, r6.length);
  let pos = 12;
  for (const [start, country] of r4) {
    view.setUint32(pos, Number(start));
    out[pos + 4] = country.charCodeAt(0);
    out[pos + 5] = country.charCodeAt(1);
    pos += 6;
  }
  for (const [start, country] of r6) {
    view.setBigUint64(pos, start);
    out[pos + 8] = country.charCodeAt(0);
    out[pos + 9] = country.charCodeAt(1);
    pos += 10;
  }
  return out;
}

export function chunks(bytes, size = 1048576) {
  const out = [];
  for (let i = 0; i < bytes.length; i += size) out.push(bytes.subarray(i, i + size));
  return out;
}

function uleb(n) {
  const out = [];
  let v = BigInt(n);
  do {
    let b = Number(v & 0x7fn);
    v >>= 7n;
    if (v > 0n) b |= 0x80;
    out.push(b);
  } while (v > 0n);
  return out;
}

// Candid binary argument of geo_chunk(nat, blob).
export function chunkArg(index, data) {
  const head = [0x44, 0x49, 0x44, 0x4c, 0x01, 0x6d, 0x7b, 0x02, 0x7d, 0x00, ...uleb(index), ...uleb(data.length)];
  const out = new Uint8Array(head.length + data.length);
  out.set(head, 0);
  out.set(data, head.length);
  return out;
}

function parseArgs(argv) {
  const opts = { canister: "analytics", environment: "ic", dryRun: false };
  const valued = ["month", "file", "canister", "environment", "identity", "out"];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a.startsWith("--") && valued.includes(a.slice(2))) {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      opts[a.slice(2)] = v;
    } else throw new Error(`unknown option ${a}`);
  }
  return opts;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

async function loadInput(opts, tmp) {
  let version = opts.month;
  let bytes;
  if (opts.file) {
    bytes = readFileSync(opts.file);
    if (!version) {
      const m = /dbip-country-lite-(\d{4}-\d{2})/.exec(basename(opts.file));
      if (!m) throw new Error("cannot tell the month from the file name: pass --month YYYY-MM");
      version = m[1];
    }
    if (!MONTH.test(version)) throw new Error(`invalid month "${version}", want YYYY-MM`);
    if (opts.file.endsWith(".gz") || (bytes[0] === 0x1f && bytes[1] === 0x8b)) bytes = gunzipSync(bytes);
  } else {
    version = version ?? new Date().toISOString().slice(0, 7);
    if (!MONTH.test(version)) throw new Error(`invalid month "${version}", want YYYY-MM`);
    const url = `https://download.db-ip.com/free/dbip-country-lite-${version}.csv.gz`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download of ${url} failed: HTTP ${res.status}`);
    const gz = Buffer.from(await res.arrayBuffer());
    writeFileSync(join(tmp, `dbip-country-lite-${version}.csv.gz`), gz);
    bytes = gunzipSync(gz);
  }
  return { version, text: Buffer.from(bytes).toString("utf8") };
}

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error) reject(new Error(`${cmd} ${args.slice(0, 3).join(" ")} failed: ${stderr || stdout || error.message}`));
      else resolve(stdout);
    });
  });
}

export async function main(argv) {
  const opts = parseArgs(argv);
  if (opts.help) {
    process.stdout.write(HELP);
    return;
  }
  const tmp = mkdtempSync(join(tmpdir(), "geo-update-"));
  try {
    const { version, text } = await loadInput(opts, tmp);
    const table = convert(text);
    const sha = createHash("sha256").update(table).digest();
    const view = new DataView(table.buffer, table.byteOffset);
    console.log(`version: ${version}`);
    console.log(`ipv4 records: ${view.getUint32(4)}`);
    console.log(`ipv6 records: ${view.getUint32(8)}`);
    console.log(`bytes: ${table.length}`);
    console.log(`sha256: ${sha.toString("hex")}`);
    if (opts.out) writeFileSync(opts.out, table);
    if (opts.dryRun) return;

    const base = ["canister", "call", opts.canister];
    const tail = ["-e", opts.environment, ...(opts.identity ? ["--identity", opts.identity] : [])];
    const call = async (method, extra) => {
      const out = await run("icp", [...base, method, ...extra, ...tail]);
      if (/\berr\b/.test(out)) {
        const hint = out.includes("not an owner") ? " (use an owner identity: --identity <name>)" : "";
        throw new Error(`${method} answered ${out.trim()}${hint}`);
      }
      return out;
    };
    await call("geo_begin", [`("${version}")`]);
    const parts = chunks(table);
    for (let i = 0; i < parts.length; i++) {
      const file = join(tmp, `chunk-${i}.bin`);
      writeFileSync(file, chunkArg(i, parts[i]));
      await call("geo_chunk", ["--args-file", file, "--args-format", "bin"]);
      console.log(`chunk ${i + 1} of ${parts.length}`);
    }
    const blob = [...sha].map((b) => `\\${b.toString(16).padStart(2, "0")}`).join("");
    await call("geo_commit", [`(blob "${blob}")`]);
    const info = await run("icp", [...base, "geo_info", "--query", ...tail]);
    console.log(info.trim());
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(`error: ${e.message}`);
    process.exit(1);
  });
}
