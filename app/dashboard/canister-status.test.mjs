import test from "node:test";
import assert from "node:assert/strict";
import { formatCycles, formatBytes, renderCanisterStatus as renderCanisterStatusHtml } from "./canister-status.js";
const renderCanisterStatus = (...args) => String(renderCanisterStatusHtml(...args));

test("formatCycles", () => {
  assert.equal(formatCycles(1234567890123), "1.23 T cycles");
  assert.equal(formatCycles(0), "0.00 T cycles");
  assert.equal(formatCycles(5000000000), "5.00 B cycles");
  assert.equal(formatCycles(10000000000), "0.01 T cycles");
});

test("formatBytes", () => {
  assert.equal(formatBytes(0), "0 B");
  assert.equal(formatBytes(1536), "1.5 KiB");
  assert.equal(formatBytes(52428800), "50.0 MiB");
  assert.equal(formatBytes(2147483648), "2.0 GiB");
});

test("renderCanisterStatus shows the three labelled values", () => {
  const html = renderCanisterStatus({ cycles: 1234567890123, memoryBytes: 52428800, stableMemoryBytes: 1536 });
  assert.ok(html.includes("data-canister-status"));
  assert.ok(html.includes('aria-label="Canister"'));
  for (const s of ["Canister", "Cycles", "Memory", "Stable memory", "1.23 T cycles", "50.0 MiB", "1.5 KiB"]) {
    assert.ok(html.includes(s), s);
  }
});
