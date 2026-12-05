import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import * as esbuild from "esbuild";
import { checkImports } from "./import-check.mjs";

function fixture(files, fn) {
  const dir = mkdtempSync(join(tmpdir(), "import-check-"));
  try {
    for (const [name, content] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, name)), { recursive: true });
      writeFileSync(join(dir, name), content);
    }
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const good = {
  "ui/html.js": "export const raw = 1;",
  "ui/theme.js": 'import { raw } from "./html.js";\nexport { raw as r } from "./html.js";\nimport("../ui/html.js");',
  "docs/index.html":
    '<script type="module">import "/ui/html.js"; import "../ui/theme.js";</script><script src="/x.js"></script>',
};

test("a clean build output has no problems", () => {
  fixture(good, (dir) => assert.deepEqual(checkImports(esbuild, dir), []));
});

test("a .ts specifier is reported with file and specifier", () => {
  fixture({ ...good, "ui/theme.js": 'import { raw } from "./html.ts";' }, (dir) => {
    const p = checkImports(esbuild, dir);
    assert.equal(p.length, 1);
    assert.match(p[0], /ui\/theme\.js/);
    assert.match(p[0], /"\.\/html\.ts"/);
  });
});

test("a .ts specifier in export-from, dynamic import and inline script is reported", () => {
  fixture(
    {
      ...good,
      "ui/a.js": 'export * from "./html.ts";',
      "ui/b.js": 'import("./html.ts");',
      "index.html": '<script type="module">import "./ui/html.ts";</script>',
    },
    (dir) => {
      const p = checkImports(esbuild, dir).join("\n");
      assert.match(p, /ui\/a\.js.*html\.ts/);
      assert.match(p, /ui\/b\.js.*html\.ts/);
      assert.match(p, /index\.html.*html\.ts/);
    },
  );
});

test("a relative specifier to a missing file is reported", () => {
  fixture({ ...good, "ui/theme.js": 'import "./missing.js";' }, (dir) => {
    const p = checkImports(esbuild, dir);
    assert.equal(p.length, 1);
    assert.match(p[0], /ui\/theme\.js/);
    assert.match(p[0], /"\.\/missing\.js"/);
  });
});

test("a root path to a missing file is reported, also in an inline script", () => {
  fixture({ ...good, "docs/index.html": '<script type="module">import "/ui/nope.js";</script>' }, (dir) => {
    const p = checkImports(esbuild, dir);
    assert.equal(p.length, 1);
    assert.match(p[0], /docs\/index\.html/);
    assert.match(p[0], /"\/ui\/nope\.js"/);
  });
});

test("an inline script resolves relative paths against its page folder", () => {
  fixture({ ...good, "docs/index.html": '<script type="module">import "./html.js";</script>' }, (dir) => {
    const p = checkImports(esbuild, dir);
    assert.equal(p.length, 1);
    assert.match(p[0], /"\.\/html\.js"/);
  });
});
