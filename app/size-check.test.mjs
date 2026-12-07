import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { collectJsImports, parsePageAssets } from "./size-check.mjs";

describe("collectJsImports", () => {
  it("collects standard static imports and re-exports", () => {
    const code = `
      import a from "./a.js";
      import { b, c as d } from "./b.js";
      import * as e from "./c.js";
      import f, { g } from "./d.js";
      import h, * as i from "./e.js";
      import "./f.js";
      export { j } from "./g.js";
      export * from "./h.js";
      export * as k from "./i.js";
    `;
    const { staticImports, dynamicImports } = collectJsImports(code);
    assert.deepEqual(staticImports.sort(), [
      "./a.js",
      "./b.js",
      "./c.js",
      "./d.js",
      "./e.js",
      "./f.js",
      "./g.js",
      "./h.js",
      "./i.js",
    ]);
    assert.deepEqual(dynamicImports, []);
  });

  it("collects minified static imports and re-exports", () => {
    const code = [
      'import{a as b}from"./a.js";',
      'import"./b.js";',
      'import*as c from"./c.js";',
      'import d,{e as f}from"./d.js";',
      'import g,*as h from"./e.js";',
      'export{i as j}from"./f.js";',
      'export*from"./g.js";',
      'export*as k from"./h.js";',
    ].join("");
    const { staticImports, dynamicImports } = collectJsImports(code);
    assert.deepEqual(staticImports.sort(), [
      "./a.js",
      "./b.js",
      "./c.js",
      "./d.js",
      "./e.js",
      "./f.js",
      "./g.js",
      "./h.js",
    ]);
    assert.deepEqual(dynamicImports, []);
  });

  it("separates dynamic imports from static imports", () => {
    const code = `
      import{x}from"./start.js";
      const load = () => import("./lazy-a.js");
      const load2 = () => __vitePreload(() => import('./lazy-b.js'), []);
      const load3 = () => __vitePreload(() => import(\`./lazy-c.js\`), []);
    `;
    const { staticImports, dynamicImports } = collectJsImports(code);
    assert.deepEqual(staticImports, ["./start.js"]);
    assert.deepEqual(dynamicImports, ["./lazy-a.js", "./lazy-b.js", "./lazy-c.js"]);
  });

  it("ignores non-import exports and property accesses", () => {
    const code = `
      export const msg = "hello";
      export function run() { return obj.import("./not-a-dynamic-import.js"); }
      const url = import.meta.url;
    `;
    const { staticImports, dynamicImports } = collectJsImports(code);
    assert.deepEqual(staticImports, []);
    assert.deepEqual(dynamicImports, []);
  });
});

describe("parsePageAssets", () => {
  it("separates start JS from lazy JS without double-counting shared chunks", () => {
    const dir = mkdtempSync(join(tmpdir(), "size-check-"));
    try {
      writeFileSync(
        join(dir, "index.html"),
        '<link rel="stylesheet" href="/app.css"><script type="module" src="/entry.js"></script>',
      );
      writeFileSync(join(dir, "app.css"), "body{}");
      writeFileSync(join(dir, "entry.js"), 'import{a}from"./shared.js";const f=()=>import("./lazy.js");');
      writeFileSync(join(dir, "shared.js"), "export const a=1;");
      writeFileSync(join(dir, "lazy.js"), 'import{a}from"./shared.js";import"./lazy-dep.js";export const b=a;');
      writeFileSync(join(dir, "lazy-dep.js"), "console.log(1);");

      const { jsFiles, lazyJsFiles, cssFiles } = parsePageAssets(dir, join(dir, "index.html"));
      assert.deepEqual([...jsFiles].sort(), [join(dir, "entry.js"), join(dir, "shared.js")]);
      assert.deepEqual([...lazyJsFiles].sort(), [join(dir, "lazy-dep.js"), join(dir, "lazy.js")]);
      assert.deepEqual([...cssFiles], [join(dir, "app.css")]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
