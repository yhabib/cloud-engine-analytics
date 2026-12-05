import test from "node:test";
import assert from "node:assert/strict";
import { spikeNoteHtml } from "./spike-note.js";

const TUESDAY = 20452; // 2025-12-30, a Tuesday
const base = { day: TUESDAY, value: 372, median: 120, metric: "visitors" };

test("first line has the weekday, the ratio and the median", () => {
  const html = spikeNoteHtml({ ...base, top: undefined });
  assert.match(html, /^Spike: 3\.1× the usual Tuesday \(median 120 visitors\)\./);
});

test("median 0 has no ratio", () => {
  const html = spikeNoteHtml({ ...base, median: 0, top: undefined });
  assert.match(html, /^Spike: well above the usual Tuesday \(median 0 visitors\)\./);
});

test("second line: loading, failed and loaded", () => {
  assert.match(spikeNoteHtml({ ...base, top: undefined }), /Loading the top source and page…/);
  assert.match(spikeNoteHtml({ ...base, top: null }), /The top source and page could not be loaded\./);
  assert.match(spikeNoteHtml({ ...base, top: { source: "Direct", page: "/pricing" } }), /Top source: Direct · Top page: \/pricing$/);
  assert.match(spikeNoteHtml({ ...base, top: { source: null, page: null } }), /Top source: none · Top page: none$/);
});

test("source and page are escaped", () => {
  const html = spikeNoteHtml({ ...base, top: { source: `<b>&"`, page: `</p><i>` } });
  assert.ok(!html.includes("<b>") && !html.includes("<i>"));
  assert.match(html, /&lt;b&gt;&amp;&quot;/);
  assert.match(html, /&lt;\/p&gt;&lt;i&gt;/);
});
