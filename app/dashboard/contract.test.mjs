import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDL } from "@icp-sdk/core/candid";
import { idlFactory } from "../lib/api.js";

const did = readFileSync(new URL("../../canister/analytics.did", import.meta.url), "utf8");
const service = idlFactory({ IDL });

// `type Name = record { a: t; b: t; }` -> { Name: ["a", "b"] }
function didRecords(text) {
  const out = {};
  for (const m of text.matchAll(/type\s+(\w+)\s*=\s*record\s*\{([^}]*)\}/g)) {
    out[m[1]] = m[2]
      .split(";")
      .map((f) => f.trim())
      .filter(Boolean)
      .map((f) => f.split(":")[0].trim())
      .sort();
  }
  return out;
}

// `type Name = variant { err: text; ok... }` -> the names of the Result types
function didResultTypes(text) {
  const out = new Set();
  for (const m of text.matchAll(/type\s+(\w+)\s*=\s*variant\s*\{([^}]*)\}/g)) {
    const fields = m[2]
      .split(";")
      .map((f) => f.trim())
      .filter(Boolean);
    const names = fields.map((f) => f.split(":")[0].trim()).sort();
    if (names.join() === "err,ok" && fields.some((f) => /^err\s*:\s*text$/.test(f))) out.add(m[1]);
  }
  return out;
}

// `name: (args) -> (ret) query;` inside `service`
function didMethods(text) {
  const body = text.slice(text.indexOf("service"));
  const out = {};
  for (const m of body.matchAll(/(\w+)\s*:\s*\(([^)]*)\)\s*->\s*\(([^)]*)\)\s*(query)?\s*;/g)) {
    const args = m[2].trim() === "" ? 0 : m[2].split(",").length;
    out[m[1]] = { args, ret: m[3].trim(), query: m[4] === "query" };
  }
  return out;
}

test("every method of idlFactory exists in the .did with the same mode and arity", () => {
  const methods = didMethods(did);
  assert.ok(Object.keys(methods).length > 0);
  for (const f of service._fields) {
    const [name, fn] = f;
    const d = methods[name];
    assert.ok(d, `${name} missing in analytics.did`);
    assert.equal(d.query, fn.annotations.includes("query"), `${name} query mode`);
    assert.equal(d.args, fn.argTypes.length, `${name} argument count`);
  }
});

test("record field names in the .did equal those in idlFactory", () => {
  const records = didRecords(did);
  const src = idlFactory.toString();
  const names = [
    "Count",
    "Row",
    "DayRow",
    "EventRow",
    "EventDayRow",
    "PageRow",
    "Stats",
    "SiteInfo",
    "HourRow",
    "SiteHours",
    "MinuteRow",
    "Realtime",
    "Resources",
  ];
  for (const name of names) {
    const m = src.match(new RegExp(`const ${name} = IDL\\.Record\\(\\{([\\s\\S]*?)\\}\\);`));
    assert.ok(m, `${name} missing in idlFactory`);
    const fields = [...m[1].matchAll(/(?:^|,)\s*(\w+)\s*:/g)].map((x) => x[1]).sort();
    assert.ok(records[name], `${name} missing in analytics.did`);
    assert.deepEqual(fields, records[name], `${name} fields`);
  }
});

test("a method of idlFactory returns a variant { ok; err: text } exactly where the .did returns a Result", () => {
  const methods = didMethods(did);
  const results = didResultTypes(did);
  assert.ok(results.size > 0);
  for (const [name, fn] of service._fields) {
    const isResult = results.has(methods[name].ret);
    const ret = fn.retTypes[0];
    if (!isResult) {
      assert.notDeepEqual(ret?._fields?.map(([n]) => n).sort(), ["err", "ok"], `${name} must not return ok/err`);
      continue;
    }
    assert.equal(fn.retTypes.length, 1, `${name} return count`);
    assert.ok(Array.isArray(ret._fields), `${name} returns a variant`);
    assert.deepEqual(ret._fields.map(([n]) => n).sort(), ["err", "ok"], `${name} variant fields`);
    const err = ret._fields.find(([n]) => n === "err")[1];
    assert.equal(err.name, "text", `${name} err type`);
    // the .did's `ok` is empty for a () method, which idlFactory writes as null
    const okIsUnit = new RegExp(`type\\s+${methods[name].ret}\\s*=\\s*variant\\s*\\{[^}]*\\bok\\s*;`).test(did);
    const ok = ret._fields.find(([n]) => n === "ok")[1];
    assert.equal(ok.name === "null", okIsUnit, `${name} ok type`);
  }
});
