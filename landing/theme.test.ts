import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "./build.ts";
import { hasRawColor, readStyle, tokenNames, usedVars } from "./css-helpers.ts";
import { startTags as rawStartTags } from "./html-helpers.mjs";
import { renderTheme } from "@cloud-engine-analytics/shared/shell.mjs";
import { mountTheme, nextTheme, readTheme, resolveTheme } from "@cloud-engine-analytics/shared/ui/theme.ts";

// startTags comes from an untyped .mjs file, so its attrs are inferred as {}; give them their real shape.
type Tag = { name: string; attrs: Record<string, string | true | undefined> };
const startTags = (html: string): Tag[] => rawStartTags(html) as Tag[];

test("readTheme defaults to system", () => {
  for (const v of [undefined, null, "", "Dark", "auto", 3]) assert.equal(readTheme(v), "system");
  for (const v of ["light", "dark", "system"]) assert.equal(readTheme(v), v);
});

test("nextTheme goes from system to the other theme first", () => {
  assert.equal(nextTheme("system", false), "dark");
  assert.equal(nextTheme("dark", false), "light");
  assert.equal(nextTheme("light", false), "system");
  assert.equal(nextTheme("system", true), "light");
  assert.equal(nextTheme("light", true), "dark");
  assert.equal(nextTheme("dark", true), "system");
  assert.equal(nextTheme("bogus", true), "light");
});

test("resolveTheme", () => {
  assert.equal(resolveTheme("light", true), "light");
  assert.equal(resolveTheme("dark", false), "dark");
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("system", false), "light");
  assert.equal(resolveTheme(null, true), "dark");
  assert.equal(resolveTheme(null, false), "light");
});

function fakes(stored: string | null, { throwing = false }: { throwing?: boolean } = {}) {
  const listeners: Record<string, () => void> = {};
  const attrs: Record<string, string> = {};
  const button = {
    innerHTML: "",
    setAttribute: (k: string, v: string) => {
      attrs[k] = v;
    },
    addEventListener: (t: string, f: () => void) => {
      listeners[t] = f;
    },
  };
  const store: { saved: Record<string, string> } = { saved: {} };
  const storage = {
    getItem: (_k: string) => {
      if (throwing) throw new Error("denied");
      return stored ?? null;
    },
    setItem: (k: string, v: string) => {
      if (throwing) throw new Error("denied");
      store.saved[k] = v;
    },
  };
  const mq: { matches: boolean; handlers: (() => void)[]; addEventListener(type: string, f: () => void): void } = {
    matches: false,
    handlers: [],
    addEventListener(_type: string, f: () => void) {
      this.handlers.push(f);
    },
  };
  const root: { dataset: Record<string, string | undefined> } = { dataset: {} };
  return { button, attrs, listeners, storage, store, mq, root, matchMedia: () => mq };
}

test("mountTheme applies the stored state and renders the button", () => {
  const f = fakes("dark");
  mountTheme(f.button, f);
  assert.equal(f.root.dataset.theme, "dark");
  assert.equal(f.attrs["aria-label"], "Theme: Dark");
  assert.equal(f.attrs.title, "Theme: Dark");
  assert.match(f.button.innerHTML, /aria-hidden="true"/);
});

test("a new visitor gets the system theme, and each click saves and applies", () => {
  const f = fakes(null);
  f.mq.matches = true;
  mountTheme(f.button, f);
  assert.equal(f.root.dataset.theme, "dark");
  assert.equal(f.attrs["aria-label"], "Theme: System");
  const icons = [f.button.innerHTML];
  f.listeners.click();
  assert.equal(f.store.saved.theme, "light");
  assert.equal(f.root.dataset.theme, "light");
  assert.equal(f.attrs["aria-label"], "Theme: Light");
  icons.push(f.button.innerHTML);
  f.listeners.click();
  assert.equal(f.store.saved.theme, "dark");
  assert.equal(f.root.dataset.theme, "dark");
  assert.equal(f.attrs.title, "Theme: Dark");
  icons.push(f.button.innerHTML);
  assert.equal(new Set(icons).size, 3);
  f.listeners.click();
  assert.equal(f.store.saved.theme, "system");
  assert.equal(f.root.dataset.theme, "dark");
});

test("a media change applies only in system", () => {
  const f = fakes("light");
  mountTheme(f.button, f);
  f.mq.matches = true;
  f.mq.handlers.forEach((h) => {
    h();
  });
  assert.equal(f.root.dataset.theme, "light");
  f.listeners.click(); // dark
  f.listeners.click(); // system, matches
  assert.equal(f.root.dataset.theme, "dark");
  f.mq.matches = false;
  f.mq.handlers.forEach((h) => {
    h();
  });
  assert.equal(f.root.dataset.theme, "light");
});

test("storage errors are ignored", () => {
  const f = fakes(null, { throwing: true });
  f.mq.matches = true;
  mountTheme(f.button, f);
  assert.equal(f.root.dataset.theme, "dark");
  f.listeners.click();
  assert.equal(f.root.dataset.theme, "light");
});

function runInline(
  stored: string | undefined,
  { throwing = false, dark = false }: { throwing?: boolean; dark?: boolean } = {},
): string | undefined {
  const m = renderTheme().match(/^<script>([\s\S]*?)<\/script>/);
  assert.ok(m);
  const src = m[1];
  const document: { documentElement: { dataset: Record<string, string | undefined> } } = {
    documentElement: { dataset: {} },
  };
  const ctx: { document: typeof document; matchMedia: (q: string) => { matches: boolean }; localStorage?: object } = {
    document,
    matchMedia: (q: string) => {
      assert.equal(q, "(prefers-color-scheme: dark)");
      return { matches: dark };
    },
  };
  if (throwing)
    Object.defineProperty(ctx, "localStorage", {
      get() {
        throw new Error("denied");
      },
    });
  else ctx.localStorage = stored === undefined ? {} : { theme: stored };
  vm.runInNewContext(src, ctx);
  return document.documentElement.dataset.theme;
}

test("inline script resolves each stored value", () => {
  assert.equal(runInline(undefined), "light");
  assert.equal(runInline(undefined, { dark: true }), "dark");
  assert.equal(runInline("light", { dark: true }), "light");
  assert.equal(runInline("dark"), "dark");
  assert.equal(runInline("system", { dark: true }), "dark");
  assert.equal(runInline("system", { dark: false }), "light");
  assert.equal(runInline("junk", { dark: true }), "dark");
  assert.equal(runInline(undefined, { throwing: true, dark: true }), "dark");
});

test("renderTheme is the inline script then the module", () => {
  assert.match(renderTheme(), /^<script>[^<]*<\/script><script type="module" src="\/ui\/theme\.js"><\/script>$/);
});

test("theme.css uses only declared tokens and no raw colour", () => {
  const css = readStyle("theme");
  for (const v of usedVars(css)) assert.ok(tokenNames().has(v), `undeclared ${v}`);
  assert.equal(hasRawColor(css), false);
});

test("built pages load the theme script first and have one toggle", async () => {
  const dir = mkdtempSync(join(tmpdir(), "theme-build-"));
  try {
    await build(dir, { ANALYTICS_CANISTER_ID: "aaaaa-bbbbb-ccccc-ddddd-cai" });
    for (const f of ["index.html", "404.html", "docs/index.html", "dashboard.html", "settings.html"]) {
      const out = readFileSync(join(dir, f), "utf8");
      const tags = startTags(out);
      const inline = tags.findIndex((t) => t.name === "script" && !("src" in t.attrs));
      const sheet = tags.findIndex((t) => t.name === "link" && t.attrs.rel === "stylesheet");
      assert.ok(inline >= 0 && inline < tags.findIndex((t) => t.name === "body"), f);
      assert.ok(out.includes(renderTheme().split("</script>")[0]), f);
      assert.ok(inline < sheet, f);
      assert.equal(tags.filter((t) => t.name === "script" && t.attrs.src === "/ui/theme.js").length, 1, f);
      assert.equal(tags.filter((t) => "data-theme-toggle" in t.attrs).length, 1, f);
      assert.ok(!out.includes("<!-- shell:"), f);
    }
    assert.match(readFileSync(join(dir, "ui", "theme.js"), "utf8"), /mountTheme/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
