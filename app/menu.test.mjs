import test from "node:test";
import assert from "node:assert/strict";
import { readStyle, tokenNames, usedVars, hasRawColor } from "./css-helpers.mjs";

const { menuHtml, nextItemIndex, init } = await import("./ui/menu.js");

test("menuHtml returns the agreed structure", () => {
  const html = menuHtml({
    label: "Actions",
    items: [
      { action: "edit", text: "Edit" },
      { action: "delete", text: "Delete", danger: true },
    ],
  });
  assert.equal(
    html,
    '<div class="menu" data-menu><button type="button" class="button button--ghost button--sm menu__trigger" aria-haspopup="menu" aria-expanded="false" aria-label="Actions">…</button><div class="menu__list" role="menu" hidden>' +
      '<button type="button" role="menuitem" class="menu__item" data-menu-action="edit">Edit</button>' +
      '<button type="button" role="menuitem" class="menu__item menu__item--danger" data-menu-action="delete">Delete</button>' +
      "</div></div>",
  );
  assert.equal(html.split("menu__item--danger").length - 1, 1);
});

test("menuHtml escapes label, action and text", () => {
  const html = menuHtml({
    label: 'a<b"&\'',
    items: [{ action: 'x"<&', text: "<i>&" }],
  });
  assert.ok(html.includes('aria-label="a&lt;b&quot;&amp;&#39;"'));
  assert.ok(html.includes('data-menu-action="x&quot;&lt;&amp;"'));
  assert.ok(html.includes(">&lt;i&gt;&amp;</button>"));
  assert.ok(!html.includes("<i>"));
});

test("nextItemIndex", () => {
  assert.equal(nextItemIndex(0, "ArrowDown", 3), 1);
  assert.equal(nextItemIndex(2, "ArrowDown", 3), 0);
  assert.equal(nextItemIndex(1, "ArrowUp", 3), 0);
  assert.equal(nextItemIndex(0, "ArrowUp", 3), 2);
  assert.equal(nextItemIndex(1, "Home", 3), 0);
  assert.equal(nextItemIndex(0, "End", 3), 2);
  assert.equal(nextItemIndex(0, "a", 3), null);
});

test("importing the module in node does not throw", () => {
  assert.equal(typeof init, "function");
});

test("menu.css uses only tokens and no raw colour", () => {
  const css = readStyle("menu");
  const tokens = tokenNames();
  for (const name of usedVars(css)) assert.ok(tokens.has(name), `unknown token ${name}`);
  assert.equal(hasRawColor(css), false);
});

test("init adds its listeners only once per root", () => {
  const added = [];
  const root = { addEventListener: (type) => added.push(type) };
  init(root);
  const count = added.length;
  assert.ok(count > 0);
  init(root);
  assert.equal(added.length, count);
});
