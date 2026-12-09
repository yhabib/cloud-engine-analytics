import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { chunkArg, chunks, convert } from "./geo-update.mjs";

const hex = (b) => Buffer.from(b).toString("hex");
const fixture = readFileSync(new URL("../canister/test/fixtures/geo.mo", import.meta.url), "utf8");
const field = (name) => {
  const m = new RegExp(`public let ${name} : Text = "([^"]*)";`).exec(fixture);
  assert.ok(m, `fixture field ${name}`);
  return m[1].replaceAll("\\n", "\n");
};
const script = fileURLToPath(new URL("./geo-update.mjs", import.meta.url));

// Record lists of a table: [[start hex, country]] per family.
function records(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset);
  const n4 = v.getUint32(4);
  const n6 = v.getUint32(8);
  const dec = (o) => String.fromCharCode(bytes[o], bytes[o + 1]);
  const r4 = [];
  const r6 = [];
  for (let i = 0; i < n4; i++) r4.push([v.getUint32(12 + 6 * i), dec(16 + 6 * i)]);
  const base = 12 + 6 * n4;
  for (let i = 0; i < n6; i++) r6.push([v.getBigUint64(base + 10 * i), dec(base + 10 * i + 8)]);
  return { r4, r6 };
}

test("fixture: table and sha256 match", () => {
  const out = convert(field("csv"));
  assert.equal(hex(out), field("table"));
  assert.equal(createHash("sha256").update(out).digest("hex"), field("sha256"));
});

test("CRLF line ends and empty lines", () => {
  const csv = field("csv").replaceAll("\n", "\r\n");
  assert.equal(hex(convert(`\r\n${csv}\r\n`)), field("table"));
});

test("empty and lowercase country", () => {
  const { r4 } = records(
    convert("192.0.2.0,192.0.2.255,fr\n198.51.100.0,198.51.100.255,\n203.0.113.0,203.0.113.255,Q1\n"),
  );
  assert.deepEqual(r4, [
    [0, "ZZ"],
    [0xc0000200, "FR"],
    [0xc0000300, "ZZ"],
  ]);
});

test("gaps at the start and the end of each family", () => {
  const { r4, r6 } = records(convert("192.0.2.0,192.0.2.255,FR\n2001:db8::,2001:db8::ffff,JP\n"));
  assert.deepEqual(r4, [
    [0, "ZZ"],
    [0xc0000200, "FR"],
    [0xc0000300, "ZZ"],
  ]);
  assert.deepEqual(r6, [
    [0n, "ZZ"],
    [0x20010db800000000n, "JP"],
    [0x20010db800000001n, "ZZ"],
  ]);
});

test("a range up to the end of the space leaves no trailing gap", () => {
  const { r4, r6 } = records(convert("0.0.0.0,255.255.255.255,DE\n::,ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff,FR\n"));
  assert.deepEqual(r4, [[0, "DE"]]);
  assert.deepEqual(r6, [[0n, "FR"]]);
});

test("neighbor ranges of one country are joined", () => {
  const { r4 } = records(convert("192.0.2.128,192.0.2.255,FR\n192.0.2.0,192.0.2.127,FR\n"));
  assert.deepEqual(r4, [
    [0, "ZZ"],
    [0xc0000200, "FR"],
    [0xc0000300, "ZZ"],
  ]);
});

test("IPv6 ranges inside one /64: the first wins", () => {
  const { r6 } = records(convert("2001:db8::,2001:db8::ffff,JP\n2001:db8::1:0:0:0,2001:db8::2:0:0:0,BR\n"));
  assert.deepEqual(r6, [
    [0n, "ZZ"],
    [0x20010db800000000n, "JP"],
    [0x20010db800000001n, "ZZ"],
  ]);
});

test("a bad address throws with its line number", () => {
  assert.throws(() => convert("192.0.2.0,192.0.2.255,FR\n192.0.2.256,192.0.2.255,FR\n"), /line 2/);
  assert.throws(() => convert("\n2001:db8::g,2001:db8::,FR\n"), /line 2/);
  assert.throws(() => convert("192.0.2.9,192.0.2.1,FR\n"), /line 1/);
});

test("chunks at 1 MiB edges", () => {
  const MiB = 1048576;
  assert.deepEqual(chunks(new Uint8Array(0)), []);
  assert.deepEqual(
    chunks(new Uint8Array(MiB)).map((c) => c.length),
    [MiB],
  );
  assert.deepEqual(
    chunks(new Uint8Array(MiB + 1)).map((c) => c.length),
    [MiB, 1],
  );
  assert.deepEqual(
    chunks(new Uint8Array(2 * MiB)).map((c) => c.length),
    [MiB, MiB],
  );
  assert.deepEqual(
    chunks(new Uint8Array(10), 4).map((c) => c.length),
    [4, 4, 2],
  );
});

test("chunkArg bytes", () => {
  assert.equal(hex(chunkArg(1, new Uint8Array([1, 2, 3]))), "4449444c016d7b027d000103010203");
  assert.equal(hex(chunkArg(0, new Uint8Array(128)).subarray(0, 13)), "4449444c016d7b027d00008001");
});

test("dry run on a gzipped file makes no icp call", () => {
  const dir = mkdtempSync(join(tmpdir(), "geo-test-"));
  try {
    const file = join(dir, "dbip-country-lite-2026-12.csv.gz");
    writeFileSync(file, gzipSync(field("csv")));
    const out = execFileSync(process.execPath, [script, "--file", file, "--dry-run"], {
      encoding: "utf8",
      env: { ...process.env, PATH: dir },
    });
    assert.match(out, /version: 2026-12/);
    assert.match(out, /ipv4 records: 5/);
    assert.match(out, /ipv6 records: 5/);
    assert.match(out, /bytes: 92/);
    assert.match(out, new RegExp(`sha256: ${field("sha256")}`));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a plain csv without month in its name needs --month", () => {
  const dir = mkdtempSync(join(tmpdir(), "geo-test-"));
  try {
    const file = join(dir, "x.csv");
    writeFileSync(file, field("csv"));
    assert.throws(() => execFileSync(process.execPath, [script, "--file", file, "--dry-run"], { stdio: "pipe" }));
    const out = execFileSync(process.execPath, [script, "--file", file, "--month", "2026-01", "--dry-run"], {
      encoding: "utf8",
    });
    assert.match(out, /version: 2026-01/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
