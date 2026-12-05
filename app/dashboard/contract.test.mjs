import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDL } from "@icp-sdk/core/candid";
import { idlFactory } from "./api.js";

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

// `name: (args) -> (ret) query;` inside `service`
function didMethods(text) {
  const body = text.slice(text.indexOf("service"));
  const out = {};
  for (const m of body.matchAll(/(\w+)\s*:\s*\(([^)]*)\)\s*->\s*\([^)]*\)\s*(query)?\s*;/g)) {
    const args = m[2].trim() === "" ? 0 : m[2].split(",").length;
    out[m[1]] = { args, query: m[3] === "query" };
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
