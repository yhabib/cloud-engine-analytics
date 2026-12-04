import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { openMenu, closeMenu, isMenuOpen, clampLeft } from "./picker.js";

class El {
  constructor(doc, tag) {
    this.ownerDocument = doc;
    this.tagName = tag.toUpperCase();
    this.attrs = {};
    this.children = [];
    this.parent = null;
    this.listeners = {};
    this.style = {};
    this.textContent = "";
    this.className = "";
  }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  appendChild(c) { c.parent = this; this.children.push(c); return c; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; }
  contains(n) { for (let x = n; x; x = x.parent) if (x === this) return true; return false; }
  addEventListener(t, f) { (this.listeners[t] ??= []).push(f); }
  removeEventListener(t, f) { this.listeners[t] = (this.listeners[t] ?? []).filter((x) => x !== f); }
  focus() { this.ownerDocument.activeElement = this; }
  getBoundingClientRect() { return this.rect ?? { left: 10, bottom: 20 }; }
  // bubbles to the parents; the setup helper adds the document
  fire(type, extra = {}) {
    const e = { type, target: this, key: extra.key, defaultPrevented: false, stopped: false,
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; } };
    for (let n = this; n && !e.stopped; n = n.parent) {
      for (const f of [...(n.listeners[type] ?? [])]) f(e);
    }
    return e;
  }
}
function makeDoc() {
  const doc = { activeElement: null, listeners: {}, defaultView: { scrollX: 0, scrollY: 100 } };
  doc.createElement = (t) => new El(doc, t);
  doc.addEventListener = (t, f) => (doc.listeners[t] ??= []).push(f);
  doc.removeEventListener = (t, f) => (doc.listeners[t] = (doc.listeners[t] ?? []).filter((x) => x !== f));
  doc.body = new El(doc, "body");
  return doc;
}
// make document the last stop of the bubbling path
function setup() {
  const doc = makeDoc();
  const button = doc.createElement("button");
  doc.body.appendChild(button);
  button.focus();
  const fire = (el, type, extra) => {
    const e = el.fire(type, extra);
    if (!e.stopped) for (const f of [...(doc.listeners[type] ?? [])]) f(e);
    return e;
  };
  return { doc, button, fire };
}
const items = [
  { value: "a", label: "Alpha", checked: false },
  { value: "b", label: "Beta", note: "12", key: "2", checked: true },
  { value: "c", label: "Gamma", checked: false },
];
const menuOf = (doc) => doc.body.children.find((c) => c.attrs.role === "menu");

test.afterEach(() => closeMenu());

test("opens a menu with roles and aria-expanded", () => {
  const { doc, button } = setup();
  openMenu(button, items, () => {});
  const menu = menuOf(doc);
  assert.ok(menu);
  assert.equal(isMenuOpen(), true);
  assert.equal(button.attrs["aria-expanded"], "true");
  assert.deepEqual(menu.children.map((c) => c.attrs.role), ["menuitemradio", "menuitemradio", "menuitemradio"]);
  assert.deepEqual(menu.children.map((c) => c.attrs["aria-checked"]), ["false", "true", "false"]);
  assert.equal(menu.style.top, "128px");
});

test("item markup: label, note, key", () => {
  const { doc, button } = setup();
  openMenu(button, items, () => {});
  const beta = menuOf(doc).children[1];
  assert.deepEqual(beta.children.map((c) => [c.tagName, c.textContent]), [["SPAN", "Beta"], ["SPAN", "12"], ["KBD", "2"]]);
  assert.equal(menuOf(doc).children[0].children.length, 1);
});

test("focus goes to the checked item, else the first", () => {
  const { doc, button } = setup();
  openMenu(button, items, () => {});
  assert.equal(doc.activeElement, menuOf(doc).children[1]);
  closeMenu();
  openMenu(button, items.map((i) => ({ ...i, checked: false })), () => {});
  assert.equal(doc.activeElement, menuOf(doc).children[0]);
});

test("arrow keys move and wrap, and are stopped", () => {
  const { doc, button, fire } = setup();
  openMenu(button, items, () => {});
  const els = menuOf(doc).children;
  let e = fire(els[1], "keydown", { key: "ArrowDown" });
  assert.equal(doc.activeElement, els[2]);
  assert.ok(e.defaultPrevented && e.stopped);
  fire(els[2], "keydown", { key: "ArrowDown" });
  assert.equal(doc.activeElement, els[0]);
  fire(els[0], "keydown", { key: "ArrowUp" });
  assert.equal(doc.activeElement, els[2]);
});

test("Enter picks, closes and returns the focus", () => {
  const { doc, button, fire } = setup();
  const picked = [];
  openMenu(button, items, (v) => picked.push(v));
  const els = menuOf(doc).children;
  fire(els[1], "keydown", { key: "ArrowUp" });
  fire(els[0], "keydown", { key: "Enter" });
  assert.deepEqual(picked, ["a"]);
  assert.equal(isMenuOpen(), false);
  assert.equal(menuOf(doc), undefined);
  assert.equal(button.attrs["aria-expanded"], "false");
  assert.equal(doc.activeElement, button);
});

test("clicking an item picks it", () => {
  const { doc, button, fire } = setup();
  const picked = [];
  openMenu(button, items, (v) => picked.push(v));
  fire(menuOf(doc).children[2], "click");
  assert.deepEqual(picked, ["c"]);
  assert.equal(doc.activeElement, button);
});

test("Escape closes and returns the focus", () => {
  const { doc, button, fire } = setup();
  const picked = [];
  openMenu(button, items, (v) => picked.push(v));
  const e = fire(menuOf(doc).children[1], "keydown", { key: "Escape" });
  assert.ok(e.defaultPrevented && e.stopped);
  assert.equal(isMenuOpen(), false);
  assert.equal(doc.activeElement, button);
  assert.deepEqual(picked, []);
  assert.equal(button.attrs["aria-expanded"], "false");
});

test("click outside closes; click inside the menu or on the button does not", () => {
  const { doc, button, fire } = setup();
  openMenu(button, items, () => {});
  fire(menuOf(doc), "click");
  assert.equal(isMenuOpen(), true);
  fire(button, "click");
  assert.equal(isMenuOpen(), true);
  fire(doc.body, "click");
  assert.equal(isMenuOpen(), false);
  assert.equal(button.attrs["aria-expanded"], "false");
});

test("opening the same button again closes; another button replaces", () => {
  const { doc, button } = setup();
  const other = doc.createElement("button");
  doc.body.appendChild(other);
  openMenu(button, items, () => {});
  openMenu(button, items, () => {});
  assert.equal(isMenuOpen(), false);
  openMenu(button, items, () => {});
  openMenu(other, items, () => {});
  assert.equal(button.attrs["aria-expanded"], "false");
  assert.equal(other.attrs["aria-expanded"], "true");
  assert.equal(doc.body.children.filter((c) => c.attrs.role === "menu").length, 1);
});

test("labels are set as text, not markup", () => {
  const { doc, button } = setup();
  openMenu(button, [{ value: "x", label: "<b>x</b>", checked: false }], () => {});
  assert.equal(menuOf(doc).children[0].children[0].textContent, "<b>x</b>");
});

test("separators only where the group changes; arrows skip them; pick returns the value", () => {
  const { doc, button, fire } = setup();
  const picked = [];
  const grouped = [
    { value: "a", label: "A", group: 1 },
    { value: "b", label: "B", group: 1 },
    { value: "c", label: "C", group: 2 },
    { value: "d", label: "D" },
    { value: "e", label: "E", group: 3 },
  ];
  openMenu(button, grouped, (v) => picked.push(v));
  const kids = menuOf(doc).children;
  assert.deepEqual(kids.map((c) => c.className === "pick-sep" ? "-" : c.children[0].textContent), ["A", "B", "-", "C", "D", "E"]);
  assert.equal(kids[2].attrs.role, "separator");
  assert.equal(kids[2].tagName, "DIV");
  const btns = kids.filter((c) => c.className !== "pick-sep");
  assert.equal(doc.activeElement, btns[0]);
  fire(btns[0], "keydown", { key: "ArrowDown" });
  assert.equal(doc.activeElement, btns[1]);
  fire(btns[1], "keydown", { key: "ArrowDown" });
  assert.equal(doc.activeElement, btns[2]);
  fire(btns[2], "keydown", { key: "ArrowUp" });
  assert.equal(doc.activeElement, btns[1]);
  fire(btns[1], "keydown", { key: "ArrowDown" });
  fire(btns[2], "keydown", { key: "Enter" });
  assert.deepEqual(picked, ["c"]);
});

test("clampLeft keeps the menu inside the viewport", () => {
  assert.equal(clampLeft(20, 250, 375), 20);
  assert.equal(clampLeft(300, 250, 375), 117);
  assert.equal(clampLeft(-30, 250, 375), 8);
  assert.equal(clampLeft(50, 400, 375), 8);
});

test("a menu opened near the right edge is clamped", () => {
  const { doc, button } = setup();
  doc.documentElement = { clientWidth: 375 };
  doc.defaultView.scrollX = 5;
  button.rect = { left: 300, bottom: 20 };
  const orig = doc.createElement;
  doc.createElement = (t) => {
    const el = orig(t);
    if (t === "div") el.rect = { left: 0, bottom: 0, width: 250 };
    return el;
  };
  openMenu(button, items, () => {});
  const left = parseFloat(menuOf(doc).style.left);
  assert.equal(left, 117 + 5);
  assert.ok(left - 5 + 250 <= 375 - 8);
});

test("without a measurable width or viewport the left stays as before", () => {
  const { doc, button } = setup();
  doc.defaultView.scrollX = 5;
  openMenu(button, items, () => {});
  assert.equal(menuOf(doc).style.left, "15px");
});

test("the menu css caps the width to the viewport", () => {
  const css = readFileSync(new URL("../styles/say.css", import.meta.url), "utf8");
  const rule = css.match(/\.dash \.pick-menu \{[^}]*\}/)[0];
  assert.match(rule, /max-width:[^;]*100vw/);
  assert.doesNotMatch(rule, /min-width:\s*250px/);
});
