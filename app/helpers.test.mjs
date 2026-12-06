import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { cssRules } from "./css-helpers.mjs";
import { startTags, visibleText } from "@cloud-engine-analytics/shared/html-helpers.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

test("cssRules splits a selector list with odd spacing and newlines", () => {
  const rules = cssRules(".a ,\n  .b>.c\n\n.d ,a:not(.x, .y){color:red;\n  margin :  0   auto }");
  assert.equal(rules.length, 1);
  assert.deepEqual(rules[0].selectors, [".a", ".b>.c .d", "a:not(.x, .y)"]);
  assert.deepEqual(rules[0].decls, { color: "red", margin: "0 auto" });
  assert.equal(rules[0].media, null);
});

test("cssRules keeps two rules with the same selector, later declaration wins", () => {
  const rules = cssRules(".a{color:red;color:blue;Width:1px !important} .a{color:green}");
  assert.equal(rules.length, 2);
  assert.deepEqual(rules[0].decls, { color: "blue", width: "1px !important" });
  assert.deepEqual(rules[1].decls, { color: "green" });
});

test("cssRules reports the media condition of nested rules", () => {
  const rules = cssRules(`
    .a { x: 1 }
    @media (max-width:   900px) { .b { x: 2 } .c { x: 3 } }
    @media (prefers-reduced-motion: reduce) { .d, .e { transition: none } }
    .f { x: 4 }`);
  assert.deepEqual(
    rules.map((r) => [r.selectors.join(","), r.media]),
    [
      [".a", null],
      [".b", "(max-width: 900px)"],
      [".c", "(max-width: 900px)"],
      [".d,.e", "(prefers-reduced-motion: reduce)"],
      [".f", null],
    ],
  );
});

test("cssRules ignores braces and rules inside comments", () => {
  const rules = cssRules("/* } { .gone { color: red } */ .a { /* ; } */ color: blue } /* { */");
  assert.deepEqual(rules, [{ selectors: [".a"], decls: { color: "blue" }, media: null }]);
});

test("cssRules gives no entries for @font-face and @keyframes", () => {
  const css = `@font-face { font-family: X; src: url("a;b.woff2") }
    @keyframes spin { from { opacity: 0 } to { opacity: 1 } }
    @-webkit-keyframes spin { 0% { opacity: 0 } }
    .a { color: red }`;
  assert.deepEqual(
    cssRules(css).map((r) => r.selectors),
    [[".a"]],
  );
  assert.deepEqual(cssRules("@font-face{font-family:X}@keyframes k{to{opacity:1}}"), []);
});

test("cssRules gives the same result for minified and pretty-printed CSS", () => {
  const pretty = `
    .a,
    .b {
      color: red;
      background: url("x;y.png");
    }
    @media (max-width: 900px) {
      .a {
        margin: 0 auto;
      }
    }`;
  const minified = '.a,.b{color:red;background:url("x;y.png")}@media (max-width:900px){.a{margin:0 auto}}';
  const expected = cssRules(pretty);
  assert.equal(expected.length, 2);
  assert.deepEqual(cssRules(minified), expected);
});

for (const dir of [join(root, "app", "styles"), join(root, "landing", "styles")]) {
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".css"))) {
    test(`cssRules parses ${dir.split("/").slice(-2).join("/")}/${file}`, () => {
      const rules = cssRules(readFileSync(join(dir, file), "utf8"));
      if (file === "fonts.css") return; // only @font-face
      assert.ok(rules.length >= 1);
      for (const r of rules) assert.ok(r.selectors.length >= 1);
    });
  }
}

test("startTags ignores attribute order and quoting", () => {
  const a = startTags(`<input id="x" type='text' name=n>`);
  const b = startTags(`<input name="n" type=text id=x>`);
  assert.deepEqual(a, [{ name: "input", attrs: { id: "x", type: "text", name: "n" } }]);
  assert.deepEqual(a, b);
});

test("startTags returns boolean attributes as true", () => {
  const [tag] = startTags(`<button disabled aria-busy=false hidden="">Go</button>`);
  assert.deepEqual(tag.attrs, { disabled: true, "aria-busy": "false", hidden: "" });
});

test("startTags skips comments", () => {
  const tags = startTags(`<!-- <div id="no"> --><p id="yes"><!-- <b> -->`);
  assert.deepEqual(tags, [{ name: "p", attrs: { id: "yes" } }]);
});

test("startTags lower-cases tag and attribute names", () => {
  const [tag] = startTags(`<DIV ID="Box" Data-Thing="A">`);
  assert.deepEqual(tag, { name: "div", attrs: { id: "Box", "data-thing": "A" } });
});

test("startTags includes self-closing tags and skips end tags and script text", () => {
  const tags = startTags(`<br/><img src="a.png" /><script>if (a<b) x = "<i>";</script><p>`);
  assert.deepEqual(
    tags.map((t) => t.name),
    ["br", "img", "script", "p"],
  );
  assert.equal(tags[1].attrs.src, "a.png");
});

for (const [page, id] of [
  ["index.html", "message"],
  ["settings/index.html", "app"],
]) {
  test(`startTags parses app/${page} and finds id "${id}"`, () => {
    const tags = startTags(readFileSync(join(here, page), "utf8"));
    assert.ok(tags.length > 0);
    assert.ok(tags.some((t) => t.attrs.id === id));
  });
}

test("visibleText removes tags, comments, script and style content", () => {
  const html = `<style>p { color: red }</style><!-- hidden --><h1 class="t">Title</h1>
    <script type="module">const a = "<b>no</b>";</script><p>Body <b>bold</b></p>`;
  assert.equal(visibleText(html), "Title Body bold");
});

test("visibleText decodes entities and collapses whitespace", () => {
  assert.equal(
    visibleText("<p>  a &lt;b&gt; &amp; &quot;c&quot; &#39;d&#39;&nbsp;e \n\n f </p>"),
    `a <b> & "c" 'd' e f`,
  );
  assert.equal(visibleText("&amp;lt;"), "&lt;");
});
