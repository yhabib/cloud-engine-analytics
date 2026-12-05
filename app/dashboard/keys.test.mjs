import test from "node:test";
import assert from "node:assert/strict";
import { shortcutOf, mountHelp } from "./keys.js";

const ev = (key, extra = {}) => ({ key, target: { tagName: "BODY" }, ...extra });

test("every shortcut", () => {
  const want = {
    s: "site",
    c: "metric",
    r: "realtime",
    d: "today",
    e: "yesterday",
    w: "7d",
    t: "30d",
    m: "mtd",
    l: "12m",
    u: "custom",
    1: "7d",
    2: "30d",
    3: "12m",
    ArrowLeft: "prev",
    ArrowRight: "next",
    Escape: "escape",
    "?": "help",
    "/": "search",
  };
  for (const [key, name] of Object.entries(want)) assert.equal(shortcutOf(ev(key)), name, key);
});

test("both cases of every letter", () => {
  const want = {
    s: "site",
    c: "metric",
    r: "realtime",
    d: "today",
    e: "yesterday",
    w: "7d",
    t: "30d",
    m: "mtd",
    l: "12m",
    u: "custom",
  };
  for (const [k, name] of Object.entries(want)) {
    assert.equal(shortcutOf(ev(k)), name, k);
    assert.equal(shortcutOf(ev(k.toUpperCase())), name, k.toUpperCase());
  }
});

test("? works with shift", () => {
  assert.equal(shortcutOf(ev("?", { shiftKey: true })), "help");
});

test("other keys give null", () => {
  for (const k of ["a", "4", "0", "Enter", "ArrowUp", " "]) assert.equal(shortcutOf(ev(k)), null);
});

test("null with each modifier", () => {
  for (const mod of ["metaKey", "ctrlKey", "altKey"]) assert.equal(shortcutOf(ev("s", { [mod]: true })), null, mod);
});

test("null in text fields and contenteditable", () => {
  for (const tagName of ["INPUT", "TEXTAREA", "SELECT", "input"])
    assert.equal(shortcutOf(ev("s", { target: { tagName } })), null, tagName);
  assert.equal(shortcutOf(ev("s", { target: { tagName: "DIV", isContentEditable: true } })), null);
  assert.equal(shortcutOf(ev("s", { target: { tagName: "DIV", getAttribute: () => "true" } })), null);
  assert.equal(shortcutOf(ev("s", { target: { tagName: "DIV", getAttribute: () => null } })), "site");
});

test("null when defaultPrevented", () => {
  assert.equal(shortcutOf(ev("s", { defaultPrevented: true })), null);
});

function fakes() {
  const mk = () => ({
    attrs: {},
    listeners: {},
    classes: new Set(),
    setAttribute(k, v) {
      this.attrs[k] = String(v);
    },
    addEventListener(t, f) {
      this.listeners[t] = f;
    },
    contains(n) {
      return n === this;
    },
    classList: null,
  });
  const button = mk(),
    panel = mk(),
    doc = mk();
  for (const o of [button, panel]) o.classList = { add: (c) => o.classes.add(c) };
  button.ownerDocument = doc;
  return { button, panel, doc };
}

test("mountHelp lists the shortcuts with kbd", () => {
  const { button, panel } = fakes();
  mountHelp(button, panel);
  const text = panel.innerHTML.replace(/<[^>]+>/g, "|");
  for (const label of [
    "Change the site",
    "Change the metric",
    "Realtime, today, yesterday",
    "Last 7 days, last 30 days",
    "Month to date, last 12 months",
    "Custom range",
    "Last 7 days, 30 days, 12 months",
    "Read one bar",
    "Back to the total",
    "Search sites",
    "Show this list",
  ]) {
    assert.ok(panel.innerHTML.includes(`<dt>${label}</dt>`), label);
  }
  const keys = [...panel.innerHTML.matchAll(/<kbd[^>]*>(.*?)<\/kbd>/g)].map((m) => m[1]);
  assert.deepEqual(keys, ["S", "C", "R", "D", "E", "W", "T", "M", "L", "1", "2", "3", "U", "←", "→", "Esc", "/", "?"]);
  assert.ok(text.length > 0);
});

test("help button toggles the panel and aria-expanded", () => {
  const { button, panel } = fakes();
  const help = mountHelp(button, panel);
  assert.equal(help.isOpen(), false);
  assert.equal(button.attrs["aria-expanded"], "false");
  button.listeners.click();
  assert.equal(help.isOpen(), true);
  assert.equal(panel.hidden, false);
  assert.equal(button.attrs["aria-expanded"], "true");
  help.toggle();
  assert.equal(help.isOpen(), false);
  help.toggle(true);
  help.toggle(true);
  assert.equal(help.isOpen(), true);
  help.toggle(false);
  assert.equal(button.attrs["aria-expanded"], "false");
});

test("a click outside closes, a click inside does not", () => {
  const { button, panel, doc } = fakes();
  const help = mountHelp(button, panel);
  help.toggle(true);
  doc.listeners.click({ target: panel });
  assert.equal(help.isOpen(), true);
  doc.listeners.click({ target: button });
  assert.equal(help.isOpen(), true);
  doc.listeners.click({ target: {} });
  assert.equal(help.isOpen(), false);
});

test("/ gives search, but not while typing", () => {
  assert.equal(shortcutOf(ev("/")), "search");
  assert.equal(shortcutOf(ev("/", { target: { tagName: "INPUT" } })), null);
  assert.equal(shortcutOf(ev("?")), "help");
});

test("mountHelp renders the help list as markup, not escaped text", () => {
  const { button, panel } = fakes();
  mountHelp(button, panel);
  assert.ok(panel.innerHTML.startsWith('<h3 class="keys-title">Keyboard shortcuts</h3><dl class="keys-list"><dt>'));
  assert.ok(!panel.innerHTML.includes("&lt;"));
});

test("singleKeys false: character keys give null, navigation keys work", () => {
  const off = { singleKeys: false };
  for (const k of ["s", "S", "c", "r", "d", "e", "w", "t", "m", "l", "u", "1", "2", "3", "?", "/"])
    assert.equal(shortcutOf(ev(k), off), null, k);
  assert.equal(shortcutOf(ev("ArrowLeft"), off), "prev");
  assert.equal(shortcutOf(ev("ArrowRight"), off), "next");
  assert.equal(shortcutOf(ev("Escape"), off), "escape");
  assert.equal(shortcutOf(ev("s"), { singleKeys: true }), "site");
});

function fakeStore(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = String(v);
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}

test("mountHelp reads the off setting from storage", () => {
  const { button, panel } = fakes();
  mountHelp(button, panel, { storage: fakeStore({ "dash-shortcuts": "off" }) });
  assert.equal(shortcutOf(ev("s")), null);
  assert.ok(!/data-keys-switch checked/.test(panel.innerHTML));
  mountHelp(fakes().button, fakes().panel, { storage: fakeStore({ "dash-shortcuts": "on" }) });
  assert.equal(shortcutOf(ev("s")), "site");
  mountHelp(fakes().button, fakes().panel, {
    storage: {
      getItem() {
        throw new Error("no");
      },
    },
  });
  assert.equal(shortcutOf(ev("s")), "site");
});

test("the switch is in the panel and writes or removes the storage key", () => {
  const { button, panel } = fakes();
  const storage = fakeStore();
  mountHelp(button, panel, { storage });
  assert.match(
    panel.innerHTML,
    /<label class="keys-switch"><input type="checkbox" role="switch" class="switch" data-keys-switch checked> Single-key shortcuts<\/label>/,
  );
  panel.listeners.change({ target: { checked: false } });
  assert.equal(storage.data["dash-shortcuts"], "off");
  assert.equal(shortcutOf(ev("s")), null);
  panel.listeners.change({ target: { checked: true } });
  assert.equal("dash-shortcuts" in storage.data, false);
  assert.equal(shortcutOf(ev("s")), "site");
  const broken = {
    getItem: () => null,
    setItem() {
      throw new Error("full");
    },
    removeItem() {
      throw new Error("full");
    },
  };
  const f = fakes();
  mountHelp(f.button, f.panel, { storage: broken });
  f.panel.listeners.change({ target: { checked: false } });
  assert.equal(shortcutOf(ev("s")), null);
  mountHelp(fakes().button, fakes().panel, { storage: fakeStore() });
});

test("the help button gets keys-btn--help", () => {
  const { button, panel } = fakes();
  mountHelp(button, panel, { storage: fakeStore() });
  assert.ok(button.classes.has("keys-btn"));
  assert.ok(button.classes.has("keys-btn--help"));
});
