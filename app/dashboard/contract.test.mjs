import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { IDL } from "@icp-sdk/core/candid";
import { idlFactory } from "./api.js";

const didText = readFileSync(new URL("../../canister/analytics.did", import.meta.url), "utf8");

// ---- Parser for the Candid subset used by analytics.did ----

function tokenize(text) {
  const src = text.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
  return src.match(/->|[A-Za-z_][A-Za-z0-9_]*|[(){}:;,=]|\S/g) ?? [];
}

// Parses one type expression starting at `pos`; returns [ast, nextPos].
// Named types stay as references, so nothing unreachable is ever interpreted.
function parseType(toks, pos) {
  const t = toks[pos];
  if (t === undefined) throw new Error("unexpected end of input while parsing a type");
  if (t === "vec" || t === "opt") {
    const [inner, next] = parseType(toks, pos + 1);
    return [{ k: t, inner }, next];
  }
  if (t === "record") {
    if (toks[pos + 1] !== "{") throw new Error(`unsupported type: record without "{"`);
    const fields = [];
    let p = pos + 2;
    while (toks[p] !== "}") {
      if (p >= toks.length) throw new Error("unterminated record");
      if (toks[p + 1] === ":") {
        const [type, next] = parseType(toks, p + 2);
        fields.push({ name: toks[p], type });
        p = next;
      } else {
        // Unnamed (tuple) field: keep it so conversion can fail loudly if reachable.
        const [, next] = parseType(toks, p);
        fields.push({ name: null, type: null });
        p = next;
      }
      if (toks[p] === ";") p++;
    }
    return [{ k: "record", fields }, p + 1];
  }
  if (/^[A-Za-z_]\w*$/.test(t)) {
    return [PRIMS.has(t) ? { k: t } : { k: "ref", name: t }, pos + 1];
  }
  throw new Error(`unsupported type token: ${t}`);
}

const PRIMS = new Set(["nat", "nat16", "text", "bool", "principal", "blob"]);
// Words that start a type we do not support; reported by name instead of treated as a ref.
const UNSUPPORTED = new Set([
  "int",
  "nat8",
  "nat32",
  "nat64",
  "int8",
  "int16",
  "int32",
  "int64",
  "float32",
  "float64",
  "null",
  "reserved",
  "empty",
  "variant",
  "func",
  "service",
]);

function skipTo(toks, pos, stop) {
  let depth = 0;
  for (let p = pos; p < toks.length; p++) {
    if (toks[p] === "{" || toks[p] === "(") depth++;
    else if (toks[p] === "}" || toks[p] === ")") depth--;
    else if (toks[p] === stop && depth === 0) return p;
  }
  throw new Error(`expected "${stop}"`);
}

// Returns { types: Map<name, tokens>, methods: Map<name, {args, rets, query}> }.
function parseDid(text) {
  const toks = tokenize(text);
  const types = new Map();
  const methods = new Map();
  let p = 0;
  while (p < toks.length) {
    if (toks[p] === "type") {
      const end = skipTo(toks, p + 3, ";");
      types.set(toks[p + 1], toks.slice(p + 3, end));
      p = end + 1;
    } else if (toks[p] === "service") {
      if (toks[p + 1] !== ":" || toks[p + 2] !== "{") throw new Error("unsupported service declaration");
      p += 3;
      while (toks[p] !== "}") {
        if (p >= toks.length) throw new Error("unterminated service");
        const name = toks[p];
        if (toks[p + 1] !== ":" || toks[p + 2] !== "(") throw new Error(`unsupported method declaration: ${name}`);
        const [args, afterArgs] = parseTypeList(toks, p + 2);
        if (toks[afterArgs] !== "->" || toks[afterArgs + 1] !== "(")
          throw new Error(`unsupported method result: ${name}`);
        const [rets, afterRets] = parseTypeList(toks, afterArgs + 1);
        let q = afterRets;
        const query = toks[q] === "query";
        if (query) q++;
        if (toks[q] !== ";") throw new Error(`unsupported annotation on method ${name}: ${toks[q]}`);
        methods.set(name, { args, rets, query });
        p = q + 1;
      }
      p++;
    } else {
      throw new Error(`unsupported top-level token: ${toks[p]}`);
    }
  }
  return { types, methods };
}

// `( [name :] T, ... )` starting at "("; returns [asts, posAfterClosingParen].
function parseTypeList(toks, pos) {
  const out = [];
  let p = pos + 1;
  while (toks[p] !== ")") {
    if (p >= toks.length) throw new Error("unterminated type list");
    if (toks[p + 1] === ":") p += 2; // argument name is ignored
    const [type, next] = parseType(toks, p);
    out.push(type);
    p = next;
    if (toks[p] === ",") p++;
  }
  return [out, p + 1];
}

// ---- Converter from parsed types to IDL types ----

function makeConverter(parsed, idl) {
  const cache = new Map();
  const resolving = new Set();
  const conv = (ast) => {
    switch (ast.k) {
      case "nat":
        return idl.Nat;
      case "nat16":
        return idl.Nat16;
      case "text":
        return idl.Text;
      case "bool":
        return idl.Bool;
      case "principal":
        return idl.Principal;
      case "blob":
        return idl.Vec(idl.Nat8);
      case "vec":
        return idl.Vec(conv(ast.inner));
      case "opt":
        return idl.Opt(conv(ast.inner));
      case "record": {
        const fields = {};
        for (const f of ast.fields) {
          if (f.name === null) throw new Error("unsupported type: record with unnamed (tuple) fields");
          fields[f.name] = conv(f.type);
        }
        return idl.Record(fields);
      }
      case "ref":
        return named(ast.name);
      default:
        throw new Error(`unsupported type: ${ast.k}`);
    }
  };
  const named = (name) => {
    if (cache.has(name)) return cache.get(name);
    if (UNSUPPORTED.has(name)) throw new Error(`unsupported type: ${name}`);
    const toks = parsed.types.get(name);
    if (!toks) throw new Error(`unknown type: ${name}`);
    if (resolving.has(name)) throw new Error(`unsupported type: recursive type ${name}`);
    resolving.add(name);
    try {
      const [ast, end] = parseType(toks, 0);
      if (end !== toks.length) throw new Error(`unsupported type: trailing tokens in ${name}`);
      const t = conv(ast);
      cache.set(name, t);
      return t;
    } finally {
      resolving.delete(name);
    }
  };
  return conv;
}

// ---- Comparison ----

// Returns a list of mismatch messages; empty when idlFactory agrees with the .did text.
function compareInterface(text) {
  const parsed = parseDid(text);
  const conv = makeConverter(parsed, IDL);
  const service = idlFactory({ IDL });
  const problems = [];
  for (const [name, fn] of service._fields) {
    const d = parsed.methods.get(name);
    if (!d) {
      problems.push(`${name}: missing in analytics.did`);
      continue;
    }
    const isQuery = fn.annotations.includes("query");
    if (d.query !== isQuery) {
      problems.push(`${name}: query mode differs (did: ${d.query}, idlFactory: ${isQuery})`);
    }
    for (const [label, want, have] of [
      ["argument", d.args, fn.argTypes],
      ["return", d.rets, fn.retTypes],
    ]) {
      if (want.length !== have.length) {
        problems.push(`${name}: ${label} count differs (did: ${want.length}, idlFactory: ${have.length})`);
        continue;
      }
      want.forEach((ast, i) => {
        const a = conv(ast).display();
        const b = have[i].display();
        if (a !== b) problems.push(`${name}: ${label} ${i} differs\n  did:        ${a}\n  idlFactory: ${b}`);
      });
    }
  }
  return problems;
}

// ---- Tests ----

test("idlFactory matches analytics.did: methods, query mode, argument and return types", () => {
  assert.ok(idlFactory({ IDL })._fields.length > 0);
  assert.deepEqual(compareInterface(didText), []);
});

test("comparison detects a changed record field type (Row.views: nat -> text)", () => {
  const changed = didText.replace(/(type Row =[^}]*?views:\s*)nat;/, "$1text;");
  assert.notEqual(changed, didText);
  const problems = compareInterface(changed);
  assert.ok(
    problems.some((m) => m.startsWith("stats:") && m.includes("return 0")),
    problems.join("\n"),
  );
});

test("comparison detects a changed return type (list_public_sites: vec text -> text)", () => {
  const changed = didText.replace("list_public_sites: () -> (vec text)", "list_public_sites: () -> (text)");
  assert.notEqual(changed, didText);
  const problems = compareInterface(changed);
  assert.ok(
    problems.some((m) => m.startsWith("list_public_sites:") && m.includes("return 0")),
    problems.join("\n"),
  );
});

test("comparison detects a removed query mode (live)", () => {
  const changed = didText.replace("live: (site: text) -> (nat) query;", "live: (site: text) -> (nat);");
  assert.notEqual(changed, didText);
  const problems = compareInterface(changed);
  assert.ok(
    problems.some((m) => m.startsWith("live:") && m.includes("query mode")),
    problems.join("\n"),
  );
});

test("parser builds IDL types for opt nat16 and blob, and rejects unsupported types", () => {
  const parsed = parseDid(`
    type Sample = record { code: opt nat16; data: blob; };
    type Tuple = record { text; text; };
    service : { f: (x: Sample) -> (opt nat16, blob) query; g: (Tuple) -> (); }
  `);
  const conv = makeConverter(parsed, IDL);
  const f = parsed.methods.get("f");
  assert.equal(f.query, true);
  assert.deepEqual(
    f.rets.map((t) => conv(t).display()),
    ["opt nat16", "vec nat8"],
  );
  assert.equal(conv(f.args[0]).display(), "record {code:opt nat16; data:vec nat8}");
  assert.throws(() => conv(parsed.methods.get("g").args[0]), /unsupported type.*tuple/);
});
