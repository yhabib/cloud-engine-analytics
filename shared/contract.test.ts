import { expect, test } from "vitest";
import { readFileSync } from "node:fs";
import { IDL } from "@icp-sdk/core/candid";
import { idlFactory } from "./api.ts";

const did = readFileSync(new URL("../canister/analytics.did", import.meta.url), "utf8");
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
  expect(Object.keys(methods).length > 0).toBeTruthy();
  for (const f of service._fields) {
    const [name, fn] = f;
    const d = methods[name];
    expect(d, `${name} missing in analytics.did`).toBeTruthy();
    expect(d.query, `${name} query mode`).toBe(fn.annotations.includes("query"));
    expect(d.args, `${name} argument count`).toBe(fn.argTypes.length);
  }
});

test("filtered_stats takes `opt bool` last in the idlFactory and in the .did", () => {
  const fn = service._fields.find(([name]) => name === "filtered_stats")![1];
  const last = fn.argTypes[fn.argTypes.length - 1];
  expect(last.display()).toBe("opt bool");
  expect(did).toMatch(/filtered_stats:\s*\([^)]*recut:\s*opt bool\)/);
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
    "Filter",
    "FilteredStats",
    "SiteInfo",
    "HourRow",
    "SiteHours",
    "MinuteRow",
    "Realtime",
    "Resources",
    "RawHitDay",
    "ZoneOffset",
    "SiteTimeZone",
  ];
  for (const name of names) {
    const m = src.match(new RegExp(`const ${name} = IDL\\.Record\\(\\{([\\s\\S]*?)\\}\\);`));
    expect(m, `${name} missing in idlFactory`).toBeTruthy();
    const fields = [...m[1].matchAll(/(?:^|,)\s*(\w+)\s*:/g)].map((x) => x[1]).sort();
    expect(records[name], `${name} missing in analytics.did`).toBeTruthy();
    expect(fields, `${name} fields`).toStrictEqual(records[name]);
  }
});

test("a method of idlFactory returns a variant { ok; err: text } exactly where the .did returns a Result", () => {
  const methods = didMethods(did);
  const results = didResultTypes(did);
  expect(results.size > 0).toBeTruthy();
  for (const [name, fn] of service._fields) {
    const isResult = results.has(methods[name].ret);
    const ret = fn.retTypes[0];
    if (!isResult) {
      expect(ret?._fields?.map(([n]) => n).sort(), `${name} must not return ok/err`).not.toStrictEqual(["err", "ok"]);
      continue;
    }
    expect(fn.retTypes.length, `${name} return count`).toBe(1);
    expect(Array.isArray(ret._fields), `${name} returns a variant`).toBeTruthy();
    expect(ret._fields.map(([n]) => n).sort(), `${name} variant fields`).toStrictEqual(["err", "ok"]);
    const err = ret._fields.find(([n]) => n === "err")[1];
    expect(err.name, `${name} err type`).toBe("text");
    // the .did's `ok` is empty for a () method, which idlFactory writes as null
    const okIsUnit = new RegExp(`type\\s+${methods[name].ret}\\s*=\\s*variant\\s*\\{[^}]*\\bok\\s*;`).test(did);
    const ok = ret._fields.find(([n]) => n === "ok")[1];
    expect(ok.name === "null", `${name} ok type`).toBe(okIsUnit);
  }
});

test("the .did defines no type named Result or Result_<n>, and every ok/err variant is named ...Result", () => {
  const names = [...did.matchAll(/^type\s+(\w+)\s*=/gm)].map((m) => m[1]);
  expect(names.filter((n) => /^Result(_\d+)?$/.test(n))).toStrictEqual([]);
  const results = didResultTypes(did);
  expect(results.size > 0).toBeTruthy();
  for (const name of results) expect(name.endsWith("Result"), `${name} must end in Result`).toBeTruthy();
});

test("Filter.op is opt of a variant with is, isNot and contains in the idlFactory and in the .did", () => {
  const fn = service._fields.find(([name]) => name === "conversions")![1];
  const filter = (fn.argTypes[3] as any)._type;
  const op = filter._fields.find(([n]) => n === "op")[1];
  expect(op.display()).toMatch(/^opt /);
  const inner = op._type;
  expect(Array.isArray(inner._fields)).toBeTruthy();
  expect(inner._fields.map(([n]) => n).sort()).toStrictEqual(["contains", "is", "isNot"]);
  for (const [, t] of inner._fields) expect(t.name).toBe("null");

  expect(did).toMatch(/type\s+Filter\s*=\s*record\s*\{[^}]*\bop:\s*opt FilterOp\s*;/);
  const m = did.match(/type\s+FilterOp\s*=\s*variant\s*\{([^}]*)\}/);
  expect(m, "FilterOp in analytics.did").toBeTruthy();
  const names = m![1]
    .split(";")
    .map((f) => f.trim())
    .filter(Boolean);
  expect(names.sort()).toStrictEqual(["contains", "is", "isNot"]);
});
