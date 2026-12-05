import test from "node:test";
import assert from "node:assert/strict";
import { openCustomPicker, closeCustomPicker, isCustomPickerOpen, checkRange } from "./custom-picker.js";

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
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  contains(n) {
    for (let x = n; x; x = x.parent) if (x === this) return true;
    return false;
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
  getBoundingClientRect() {
    return { left: 10, bottom: 20 };
  }
  // bubbles to the parents; the setup helper adds the document
  fire(type, extra = {}) {
    const e = {
      type,
      target: this,
      key: extra.key,
      defaultPrevented: false,
      stopped: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {
        this.stopped = true;
      },
    };
    for (let n = this; n && !e.stopped; n = n.parent) {
      for (const f of [...(n.listeners[type] ?? [])]) f(e);
    }
    return e;
  }
}
function makeDoc() {
  const doc = { activeElement: null, listeners: {}, defaultView: { scrollX: 0, scrollY: 100 } };
  doc.createElement = (t) => new El(doc, t);
  doc.addEventListener = (t, f) => {
    doc.listeners[t] ??= [];
    return doc.listeners[t].push(f);
  };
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

const range = { from: "2026-03-01", to: "2026-03-09", min: "2025-11-01", max: "2026-12-04" };
const MM = { min: range.min, max: range.max };
const formOf = (doc) => doc.body.children.find((c) => c.attrs.role === "dialog");
const find = (el, pred) => {
  if (pred(el)) return el;
  for (const c of el.children) {
    const r = find(c, pred);
    if (r) return r;
  }
  return null;
};
const byText = (form, t) => find(form, (e) => e.tagName === "BUTTON" && e.textContent === t);
const inputs = (form) => {
  const r = [];
  const w = (e) => {
    if (e.tagName === "INPUT") r.push(e);
    e.children.forEach(w);
  };
  w(form);
  return r;
};
const alertOf = (form) => find(form, (e) => e.attrs.role === "alert");

test.afterEach(() => closeCustomPicker());

test("checkRange cases", () => {
  assert.equal(checkRange("2026-03-01", "2026-03-09", MM), null);
  assert.equal(checkRange("2026-03-03", "2026-03-03", MM), null);
  assert.equal(checkRange(range.min, range.max, MM), null);
  assert.equal(checkRange("", "2026-03-09", MM), "Pick both dates.");
  assert.equal(checkRange("2026-03-01", "", MM), "Pick both dates.");
  assert.equal(checkRange("2026-02-30", "2026-03-09", MM), "Pick both dates.");
  assert.equal(checkRange("2026-3-1", "2026-03-09", MM), "Pick both dates.");
  assert.equal(checkRange("2026-03-09", "2026-03-01", MM), "Pick a start date on or before the end date.");
  const msg = `Pick dates from ${range.min} to ${range.max}.`;
  assert.equal(checkRange("2025-10-31", "2026-03-01", MM), msg);
  assert.equal(checkRange("2026-03-01", "2026-12-05", MM), msg);
});

test("opens a dialog with fields, note and empty alert", () => {
  const { doc, button } = setup();
  openCustomPicker(button, range, () => {});
  const form = formOf(doc);
  assert.equal(form.tagName, "FORM");
  assert.equal(form.attrs["aria-label"], "Custom range");
  assert.equal(button.attrs["aria-expanded"], "true");
  const [from, to] = inputs(form);
  assert.equal(from.value, "2026-03-01");
  assert.equal(to.value, "2026-03-09");
  assert.equal(from.attrs.type, "date");
  assert.equal(from.attrs.min, range.min);
  assert.equal(to.attrs.max, range.max);
  assert.equal(alertOf(form).textContent, "");
  assert.equal(doc.activeElement, from);
  assert.equal(form.style.top, "128px");
  assert.ok(find(form, (e) => e.textContent === "Dates are UTC days."));
});

test("apply with valid dates calls onApply once and closes", () => {
  const { doc, button, fire } = setup();
  const calls = [];
  openCustomPicker(button, range, (a, b) => calls.push([a, b]));
  const form = formOf(doc);
  const [from, to] = inputs(form);
  from.value = "2026-02-01";
  to.value = "2026-02-10";
  fire(form, "submit");
  assert.deepEqual(calls, [["2026-02-01", "2026-02-10"]]);
  assert.equal(isCustomPickerOpen(), false);
  assert.equal(formOf(doc), undefined);
  assert.equal(doc.activeElement, button);
  assert.equal(button.attrs["aria-expanded"], "false");
});

test("invalid range shows the error and stays open", () => {
  const { doc, button, fire } = setup();
  const calls = [];
  openCustomPicker(button, range, (a, b) => calls.push([a, b]));
  const form = formOf(doc);
  const [from, to] = inputs(form);
  from.value = "2026-03-09";
  to.value = "2026-03-01";
  const e = fire(form, "submit");
  assert.equal(e.defaultPrevented, true);
  assert.equal(calls.length, 0);
  assert.equal(isCustomPickerOpen(), true);
  assert.equal(alertOf(form).textContent, "Pick a start date on or before the end date.");
});

test("Escape closes without onApply and returns focus", () => {
  const { doc, button, fire } = setup();
  let n = 0;
  openCustomPicker(button, range, () => n++);
  fire(inputs(formOf(doc))[0], "keydown", { key: "Escape" });
  assert.equal(n, 0);
  assert.equal(isCustomPickerOpen(), false);
  assert.equal(doc.activeElement, button);
});

test("Cancel closes without onApply and returns focus", () => {
  const { doc, button, fire } = setup();
  let n = 0;
  openCustomPicker(button, range, () => n++);
  fire(byText(formOf(doc), "Cancel"), "click");
  assert.equal(n, 0);
  assert.equal(isCustomPickerOpen(), false);
  assert.equal(doc.activeElement, button);
});

test("click outside closes; click inside does not", () => {
  const { doc, button, fire } = setup();
  let n = 0;
  openCustomPicker(button, range, () => n++);
  fire(inputs(formOf(doc))[0], "click");
  assert.equal(isCustomPickerOpen(), true);
  fire(doc.body, "click");
  assert.equal(isCustomPickerOpen(), false);
  assert.equal(n, 0);
});

test("a second open from the same button closes it", () => {
  const { doc, button } = setup();
  openCustomPicker(button, range, () => {});
  assert.equal(isCustomPickerOpen(), true);
  openCustomPicker(button, range, () => {});
  assert.equal(isCustomPickerOpen(), false);
  assert.equal(formOf(doc), undefined);
});

test("opening from another button replaces the picker", () => {
  const { doc, button } = setup();
  const other = doc.createElement("button");
  doc.body.appendChild(other);
  openCustomPicker(button, range, () => {});
  openCustomPicker(other, range, () => {});
  assert.equal(doc.body.children.filter((c) => c.attrs.role === "dialog").length, 1);
  assert.equal(button.attrs["aria-expanded"], "false");
  assert.equal(other.attrs["aria-expanded"], "true");
});
