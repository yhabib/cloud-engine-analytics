import test from "node:test";
import assert from "node:assert/strict";
import { mountNav } from "./nav.js";

class El {
  constructor(doc, tag) {
    this.ownerDocument = doc;
    this.tagName = tag.toUpperCase();
    this.attrs = {};
    this.children = [];
    this.parent = null;
    this.listeners = {};
  }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
  }
  getAttribute(k) {
    return this.attrs[k] ?? null;
  }
  appendChild(c) {
    c.parent = this;
    this.children.push(c);
    return c;
  }
  contains(n) {
    for (let x = n; x; x = x.parent) if (x === this) return true;
    return false;
  }
  querySelector(tag) {
    return this.children.find((c) => c.tagName === tag.toUpperCase()) ?? null;
  }
  addEventListener(t, f) {
    this.listeners[t] ??= [];
    this.listeners[t].push(f);
  }
  removeEventListener(t, f) {
    this.listeners[t] = (this.listeners[t] ?? []).filter((x) => x !== f);
  }
  focus() {
    this.ownerDocument.activeElement = this;
  }
}
function setup() {
  const doc = { activeElement: null, listeners: {} };
  doc.addEventListener = (t, f) => {
    doc.listeners[t] ??= [];
    return doc.listeners[t].push(f);
  };
  doc.removeEventListener = (t, f) => (doc.listeners[t] = (doc.listeners[t] ?? []).filter((x) => x !== f));
  const body = new El(doc, "body");
  const toggle = body.appendChild(new El(doc, "button"));
  toggle.setAttribute("aria-expanded", "false");
  const nav = body.appendChild(new El(doc, "nav"));
  const a1 = nav.appendChild(new El(doc, "a"));
  const a2 = nav.appendChild(new El(doc, "a"));
  const outside = body.appendChild(new El(doc, "p"));
  mountNav(toggle, nav);
  const fire = (el, type, extra = {}) => {
    const e = {
      type,
      target: el,
      key: extra.key,
      stopped: false,
      stopPropagation() {
        this.stopped = true;
      },
    };
    for (let n = el; n && !e.stopped; n = n.parent) for (const f of [...(n.listeners[type] ?? [])]) f(e);
    for (const f of [...(doc.listeners[type] ?? [])]) f(e);
  };
  return { doc, toggle, nav, a1, a2, outside, fire };
}

test("toggle click opens and closes", () => {
  const { toggle, fire } = setup();
  fire(toggle, "click");
  assert.equal(toggle.attrs["aria-expanded"], "true");
  fire(toggle, "click");
  assert.equal(toggle.attrs["aria-expanded"], "false");
});

test("opening focuses the first link", () => {
  const { doc, toggle, a1, fire } = setup();
  fire(toggle, "click");
  assert.equal(doc.activeElement, a1);
});

test("outside click closes, inside nav background click does not", () => {
  const { toggle, nav, outside, fire } = setup();
  fire(toggle, "click");
  fire(nav, "click");
  assert.equal(toggle.attrs["aria-expanded"], "true");
  fire(outside, "click");
  assert.equal(toggle.attrs["aria-expanded"], "false");
});

test("click on a link closes", () => {
  const { toggle, a2, fire } = setup();
  fire(toggle, "click");
  fire(a2, "click");
  assert.equal(toggle.attrs["aria-expanded"], "false");
});

test("Escape closes and focuses the toggle", () => {
  const { doc, toggle, a1, fire } = setup();
  fire(toggle, "click");
  fire(a1, "keydown", { key: "Escape" });
  assert.equal(toggle.attrs["aria-expanded"], "false");
  assert.equal(doc.activeElement, toggle);
});
